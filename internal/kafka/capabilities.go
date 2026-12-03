// Copyright 2026 The kafkito Authors.
// Licensed under the Apache License, Version 2.0.

package kafka

import (
	"context"
	"errors"
	"time"

	"github.com/twmb/franz-go/pkg/kadm"
	"github.com/twmb/franz-go/pkg/kerr"

	"github.com/FinkeFlo/kafkito/internal/config"
	"github.com/FinkeFlo/kafkito/internal/connerr"
)

// Capabilities reports which admin-level operations the configured Kafka
// user on a cluster is allowed to perform. Missing capabilities are NOT
// fatal: kafkito degrades gracefully and marks the corresponding UI parts
// as disabled with the permission it would need.
type Capabilities struct {
	DescribeCluster bool `json:"describe_cluster"`
	ListTopics      bool `json:"list_topics"`
	DescribeConfigs bool `json:"describe_configs"`
	ListGroups      bool `json:"list_groups"`

	// Write capabilities — probed with validate-only / dry-run API calls.
	CreateTopic  bool `json:"create_topic"`
	DeleteTopic  bool `json:"delete_topic"`
	AlterConfigs bool `json:"alter_configs"`

	// Errors carries per-probe error messages so the UI can surface the
	// concrete reason (e.g. "CLUSTER_AUTHORIZATION_FAILED").
	Errors map[string]string `json:"errors,omitempty"`

	ProbedAt time.Time `json:"probed_at"`
}

type capCache struct {
	caps *Capabilities
	at   time.Time
}

const capCacheTTL = 60 * time.Second

// Capabilities returns the capability probe result for the named cluster,
// using a 60-second cache.
//
// The probe runs without holding mu. If the idle janitor evicted the cluster
// in the meantime, the result is returned but not cached, so no entry is left
// behind for a cluster that is gone.
func (r *Clusters) Capabilities(ctx context.Context, cluster string) (*Capabilities, error) {
	r.mu.Lock()
	r.touchAdhocLocked(cluster)
	_, known := r.clusters[cluster]
	c, cached := r.caps[cluster]
	r.mu.Unlock()
	if !known {
		return nil, ErrUnknownCluster
	}
	if cached && time.Since(c.at) < capCacheTTL {
		return c.caps, nil
	}
	caps, err := r.probeCapabilities(ctx, cluster)
	if err != nil {
		return nil, err
	}
	// A request that ends mid-probe fails the remaining probes with its own
	// cancellation, not with anything the cluster said. Caching that would
	// report missing capabilities to every caller for the whole TTL.
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	r.mu.Lock()
	if _, ok := r.clusters[cluster]; ok {
		r.caps[cluster] = capCache{caps: caps, at: time.Now()}
	}
	r.mu.Unlock()
	return caps, nil
}

// RefreshCapabilities invalidates the cache entry for one cluster.
func (r *Clusters) RefreshCapabilities(cluster string) {
	r.mu.Lock()
	delete(r.caps, cluster)
	r.mu.Unlock()
}

func (r *Clusters) probeCapabilities(ctx context.Context, cluster string) (*Capabilities, error) {
	adm, err := r.Admin(cluster)
	if err != nil {
		return nil, err
	}
	caps := &Capabilities{
		Errors:   map[string]string{},
		ProbedAt: time.Now(),
	}

	// All probes run sequentially with short timeouts. A failing probe
	// only flips its own flag, never aborts the whole thing.
	private := config.IsAdhocClusterName(cluster)
	probe := func(name string, fn func(ctx context.Context) error) bool {
		pctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		if err := fn(pctx); err != nil {
			caps.Errors[name] = capabilityErr(err, private)
			return false
		}
		return true
	}

	caps.DescribeCluster = probe("describe_cluster", func(ctx context.Context) error {
		bds, err := adm.ListBrokers(ctx)
		if err != nil {
			return err
		}
		if len(bds) == 0 {
			return errNoBrokersReturned
		}
		return nil
	})

	caps.ListTopics = probe("list_topics", func(ctx context.Context) error {
		_, err := adm.ListTopics(ctx)
		return err
	})

	caps.DescribeConfigs = probe("describe_configs", func(ctx context.Context) error {
		// Probe with an empty topic name list -> brokers reject unauthorized
		// callers with TOPIC_AUTHORIZATION_FAILED / CLUSTER_AUTHORIZATION_FAILED.
		// Use a very unlikely topic name so success doesn't depend on
		// a topic existing.
		rcs, err := adm.DescribeTopicConfigs(ctx, "__kafkito_probe__")
		if err != nil {
			return err
		}
		var firstErr error
		for _, rc := range rcs {
			if rc.Err == nil {
				return nil
			}
			if errors.Is(rc.Err, kerr.UnknownTopicOrPartition) {
				// We have DESCRIBE on configs but the topic is absent -> good.
				return nil
			}
			if firstErr == nil {
				firstErr = rc.Err
			}
		}
		return firstErr
	})

	caps.ListGroups = probe("list_groups", func(ctx context.Context) error {
		_, err := adm.ListGroups(ctx)
		return err
	})

	caps.CreateTopic = probe("create_topic", func(ctx context.Context) error {
		rs, err := adm.ValidateCreateTopics(ctx, 1, 1, nil, "__kafkito_probe_create__")
		if err != nil {
			return err
		}
		for _, r := range rs {
			if r.Err == nil {
				return nil
			}
			// TOPIC_ALREADY_EXISTS means we're authorized to create; topic just exists.
			if errors.Is(r.Err, kerr.TopicAlreadyExists) {
				return nil
			}
			return r.Err
		}
		return nil
	})

	caps.DeleteTopic = probe("delete_topic", func(ctx context.Context) error {
		// DeleteTopics has no validate-only. Attempting to delete a nonexistent
		// topic returns UNKNOWN_TOPIC_OR_PARTITION when authorized and
		// TOPIC_AUTHORIZATION_FAILED when not.
		rs, err := adm.DeleteTopics(ctx, "__kafkito_probe_delete_never_exists__")
		if err != nil {
			return err
		}
		r, ok := rs["__kafkito_probe_delete_never_exists__"]
		if !ok {
			return nil
		}
		if r.Err == nil || errors.Is(r.Err, kerr.UnknownTopicOrPartition) {
			return nil
		}
		return r.Err
	})

	caps.AlterConfigs = probe("alter_configs", func(ctx context.Context) error {
		rs, err := adm.ValidateAlterTopicConfigs(ctx,
			[]kadm.AlterConfig{{Op: kadm.SetConfig, Name: "retention.ms", Value: strPtr("60000")}},
			"__kafkito_probe_alter__",
		)
		if err != nil {
			return err
		}
		if len(rs) == 0 {
			return nil
		}
		r := rs[0]
		if r.Err == nil || errors.Is(r.Err, kerr.UnknownTopicOrPartition) {
			return nil
		}
		return r.Err
	})

	return caps, nil
}

func strPtr(s string) *string { return &s }

// errNoBrokersReturned: the cluster answered, but without brokers.
var errNoBrokersReturned = errors.New("no brokers returned")

// classifyErr returns a compact, UI-friendly label for an error.
func classifyErr(err error) string {
	if err == nil {
		return ""
	}
	if ke := (*kerr.Error)(nil); errors.As(err, &ke) {
		return ke.Message
	}
	return err.Error()
}

// capabilityErr is errLabel for a failed capability probe; an empty broker
// list keeps its own text on every cluster.
func capabilityErr(err error, private bool) string {
	if errors.Is(err, errNoBrokersReturned) {
		return classifyErr(err)
	}
	return errLabel(err, private)
}

// errLabel is classifyErr for a text a 200 response carries per item: a
// capability probe, a group of the group list or a consumer of a topic. On
// a private cluster any other error than a broker error code is a
// connection error and becomes the fixed text of its class (see connerr),
// which never names an address.
func errLabel(err error, private bool) string {
	if _, isCode := errors.AsType[*kerr.Error](err); private && err != nil && !isCode {
		return connerr.Message(err)
	}
	return classifyErr(err)
}
