// Copyright 2026 The kafkito Authors.
// Licensed under the Apache License, Version 2.0.

package kafka

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/twmb/franz-go/pkg/kadm"
	"github.com/twmb/franz-go/pkg/kfake"
)

// TestListTopicConsumers_EmptyGroupsNeedCommitsOnTopic runs the real kadm
// calls against kfake. kadm.FetchOffsetsForTopics reports -1 for every
// partition the group never committed to, so a group without members must
// only be listed for the topics it actually committed offsets on.
func TestListTopicConsumers_EmptyGroupsNeedCommitsOnTopic(t *testing.T) {
	t.Parallel()

	c, err := kfake.NewCluster(kfake.NumBrokers(1), kfake.SeedTopics(2, "topic-a", "topic-b"))
	require.NoError(t, err)
	t.Cleanup(c.Close)
	env := kfakeEnvFor(t, c, "topic-a", nil)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	adm := kadm.NewClient(env.cl)
	commit := func(group, topic string, partitions ...int32) {
		t.Helper()
		var os kadm.Offsets
		for _, p := range partitions {
			os.AddOffset(topic, p, 0, -1)
		}
		resp, err := adm.CommitOffsets(ctx, group, os)
		require.NoError(t, err)
		require.NoError(t, resp.Error())
	}
	commit("idle-on-a", "topic-a", 0, 1)
	commit("idle-on-a-partly", "topic-a", 1)
	commit("idle-on-b", "topic-b", 0, 1)

	got, err := env.reg.ListTopicConsumers(ctx, kfakeCluster, "topic-a")
	require.NoError(t, err)

	byGroup := map[string]TopicConsumer{}
	for _, tc := range got {
		byGroup[tc.GroupID] = tc
	}
	require.NotContains(t, byGroup, "idle-on-b", "a group that never committed on topic-a is not its consumer")
	require.Contains(t, byGroup, "idle-on-a")
	require.Equal(t, []int32{0, 1}, byGroup["idle-on-a"].PartitionsAssigned)
	require.Contains(t, byGroup, "idle-on-a-partly")
	require.Equal(t, []int32{1}, byGroup["idle-on-a-partly"].PartitionsAssigned)
	require.Len(t, got, 2)
}
