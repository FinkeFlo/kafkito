// Copyright 2026 The kafkito Authors.
// Licensed under the Apache License, Version 2.0.

package kafka

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/twmb/franz-go/pkg/kadm"
	"github.com/twmb/franz-go/pkg/kerr"
	"github.com/twmb/franz-go/pkg/kfake"
	"github.com/twmb/franz-go/pkg/kgo"
	"github.com/twmb/franz-go/pkg/kmsg"

	"github.com/FinkeFlo/kafkito/internal/config"
	"github.com/FinkeFlo/kafkito/internal/connerr"
)

// rowDialAddr is the TEST-NET address the refused dials of these tests name.
const rowDialAddr = "192.0.2.7"

// refusedRowDial is a refused dial to rowDialAddr, wrapped the way kadm
// wraps a failed request.
func refusedRowDial() error {
	return fmt.Errorf("unable to fetch offsets: %w", &net.OpError{
		Op: "dial", Net: "tcp",
		Addr: &net.TCPAddr{IP: net.ParseIP(rowDialAddr), Port: 9092},
		Err:  syscall.ECONNREFUSED,
	})
}

// A per-group error of a private cluster that is not a broker error code is
// the fixed text of its connection class; broker error codes keep their
// message, and configured clusters keep the full error.
func TestErrLabel(t *testing.T) {
	t.Parallel()

	dial := refusedRowDial()
	for _, tc := range []struct {
		name    string
		err     error
		private bool
		want    string
	}{
		{"nil", nil, true, ""},
		{"private dial error", dial, true, connerr.Refused.Message()},
		{"private broker code", kerr.GroupAuthorizationFailed, true, kerr.GroupAuthorizationFailed.Message},
		{"private wrapped broker code", fmt.Errorf("fetch: %w", kerr.GroupAuthorizationFailed), true, kerr.GroupAuthorizationFailed.Message},
		{"private other error", errors.New("unexpected " + rowDialAddr), true, connerr.Unreachable.Message()},
		{"private broker code wrapped with an address", fmt.Errorf("broker %s:9092: %w", rowDialAddr, kerr.GroupAuthorizationFailed), true, kerr.GroupAuthorizationFailed.Message},
		{"private joined dial error and broker code", errors.Join(dial, kerr.GroupAuthorizationFailed), true, kerr.GroupAuthorizationFailed.Message},
		{"private shard errors with a broker code", &kadm.ShardErrors{Errs: []kadm.ShardError{{Err: dial}, {Err: kerr.GroupAuthorizationFailed}}}, true, kerr.GroupAuthorizationFailed.Message},
		{"private shard errors with a dial error only", &kadm.ShardErrors{Errs: []kadm.ShardError{{Err: dial}}}, true, connerr.Refused.Message()},
		{"private auth error", &kadm.AuthError{Err: kerr.GroupAuthorizationFailed}, true, kerr.GroupAuthorizationFailed.Message},
		{"private deadline", fmt.Errorf("unable to fetch offsets: %w", context.DeadlineExceeded), true, connerr.Timeout.Message()},
		{"configured dial error", dial, false, dial.Error()},
		{"configured broker code", kerr.GroupAuthorizationFailed, false, kerr.GroupAuthorizationFailed.Message},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got := errLabel(tc.err, tc.private)
			assert.Equal(t, tc.want, got)
			if tc.private {
				assert.NotContains(t, got, rowDialAddr)
			}
		})
	}
}

// The per-group error of a private cluster's topic consumer names no
// address: a failed offset fetch and a failed describe become class texts.
func TestBuildTopicConsumers_PrivateRowErrorsNameNoAddress(t *testing.T) {
	t.Parallel()

	failing := func(context.Context, string) (map[int32]int64, error) { return nil, refusedRowDial() }
	got := buildTopicConsumers(context.Background(), []topicConsumerInput{
		{GroupID: "billing", State: "Stable", AssigningMembers: 1, AssignedPartitions: []int32{0}},
	}, map[int32]int64{0: 10}, true, failing, true)
	require.Len(t, got, 1)
	assert.Equal(t, connerr.Refused.Message(), got[0].Error)

	described := kadm.DescribedGroups{"billing": {Group: "billing", State: "Stable", Err: refusedRowDial()}}
	cands := candidatesFromKadm("orders", kadm.ListedGroups{}, described, true)
	require.Len(t, cands, 1)
	assert.Equal(t, connerr.Refused.Message(), cands[0].DescribeErr)
}

// rowErrorCluster is a private cluster on a kfake broker with topic "orders"
// and group "billing", whose one member is assigned the topic and has
// consumed from it. From then on the first OffsetFetch request drops the
// connection, and every dial of the cluster's client after that is refused
// with an error naming rowDialAddr.
func rowErrorCluster(t *testing.T) (*Registry, string) {
	t.Helper()
	c, err := kfake.NewCluster(kfake.NumBrokers(1), kfake.SeedTopics(1, "orders"))
	require.NoError(t, err)
	t.Cleanup(c.Close)

	var refuse atomic.Bool
	reg := NewRegistry(nil, slog.New(slog.DiscardHandler))
	t.Cleanup(reg.Close)
	reg.adhocDial = func(ctx context.Context, network, addr string) (net.Conn, error) {
		if refuse.Load() {
			return nil, &net.OpError{
				Op: "dial", Net: network,
				Addr: &net.TCPAddr{IP: net.ParseIP(rowDialAddr), Port: 9092},
				Err:  syscall.ECONNREFUSED,
			}
		}
		var d net.Dialer
		return d.DialContext(ctx, network, addr)
	}
	name, err := reg.UseAdhoc(config.ClusterConfig{Brokers: c.ListenAddrs()})
	require.NoError(t, err)

	// The member joins, fetches its offsets and consumes one record before
	// the OffsetFetch below is armed, so only the cluster's client meets it.
	member, err := kgo.NewClient(
		kgo.SeedBrokers(c.ListenAddrs()...),
		kgo.ConsumerGroup("billing"),
		kgo.ConsumeTopics("orders"),
		kgo.DisableAutoCommit(),
	)
	require.NoError(t, err)
	t.Cleanup(member.Close)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	require.NoError(t, member.ProduceSync(ctx, &kgo.Record{Topic: "orders", Value: []byte("v")}).FirstErr())
	fetches := member.PollRecords(ctx, 1)
	require.NoError(t, fetches.Err())
	require.Equal(t, 1, fetches.NumRecords())

	c.ControlKey(int16(kmsg.OffsetFetch), func(kmsg.Request) (kmsg.Response, error, bool) {
		refuse.Store(true)
		return nil, errors.New("drop the connection"), true
	})
	return reg, name
}

// The per-group error fields of a private cluster's group list and topic
// consumers name no address when the offset fetch fails in transport. A
// describe error per group is always a broker error code in kadm (transport
// failures fail the whole call), so only the offset fetch is driven here;
// TestErrLabel and TestBuildTopicConsumers_PrivateRowErrorsNameNoAddress
// cover the describe path.
func TestPrivateGroupRows_TransportErrorNamesNoAddress(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name string
		rows func(context.Context, *Registry, string) ([]string, error)
	}{
		{"group list", func(ctx context.Context, reg *Registry, name string) ([]string, error) {
			groups, err := reg.ListGroups(ctx, name)
			out := make([]string, 0, len(groups))
			for _, g := range groups {
				out = append(out, g.Error)
			}
			return out, err
		}},
		{"topic consumers", func(ctx context.Context, reg *Registry, name string) ([]string, error) {
			consumers, err := reg.ListTopicConsumers(ctx, name, "orders")
			out := make([]string, 0, len(consumers))
			for _, c := range consumers {
				out = append(out, c.Error)
			}
			return out, err
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			reg, name := rowErrorCluster(t)
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			rows, err := tc.rows(ctx, reg, name)
			require.NoError(t, err)
			require.Len(t, rows, 1)
			assert.Equal(t, connerr.Refused.Message(), rows[0])
			assert.NotContains(t, rows[0], rowDialAddr)
			assert.NotContains(t, rows[0], "9092")
			assert.NotContains(t, rows[0], "dial")
		})
	}
}
