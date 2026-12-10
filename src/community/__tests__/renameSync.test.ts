import { gql } from "@apollo/client";
import type { NormalizedCacheObject } from "../../cache/inmemory/types.js";

import {
  FEED_QUERY,
  PROFILE_QUERY,
  RENAME_PROFILE_MUTATION,
  USER_COUNT,
  createCommunityClient,
  createCommunityMockLink,
  createMockServer,
} from "../index.js";

describe("改名后的三边名字同步", () => {
  it("mutation 返回的 User 原地覆盖归一化实体，列表与个人页立即一致", async () => {
    const server = createMockServer();
    const client = createCommunityClient({
      link: createCommunityMockLink(server),
    });

    const feedResult = await client.query({ query: FEED_QUERY });
    const profileResult = await client.query({
      query: PROFILE_QUERY,
      variables: { userId: "user-1" },
    });

    expect(feedResult.data?.feed[0].author.name).toBe("User 1");
    expect(profileResult.data?.user.name).toBe("User 1");

    await client.mutate({
      mutation: RENAME_PROFILE_MUTATION,
      variables: { userId: "user-1", name: "Alice Renamed" },
    });

    // 服务端状态已更新
    expect(server.getUser("user-1")?.name).toBe("Alice Renamed");

    // 个人页重新读缓存（不发网络请求）就是新名字
    const profileAfter = client.readQuery<{
      user: { id: string; name: string };
    }>({
      query: PROFILE_QUERY,
      variables: { userId: "user-1" },
    });
    expect(profileAfter?.user.name).toBe("Alice Renamed");

    // 列表卡片作者（post-1 的作者是 user-1）同样读到新名字
    const feedAfter = client.readQuery<{
      feed: { id: string; author: { id: string; name: string } }[];
    }>({ query: FEED_QUERY });
    const postOne = feedAfter?.feed.find(
      (post: { id: string }) => post.id === "post-1"
    );
    expect(postOne?.author.name).toBe("Alice Renamed");

    // 评论区里所有 user-1 的评论也全部更新，一条都不许对不上
    const staleComments: string[] = [];
    const postsAfter = feedAfter?.feed ?? [];
    for (const post of postsAfter) {
      const fullPost = client.cache.readFragment<{
        comments: {
          id: string;
          author: { id: string; name: string };
        }[];
      }>({
        id: `Post:${post.id}`,
        fragment: gql`
          fragment PostComments on Post {
            comments {
              id
              author {
                id
                name
              }
            }
          }
        `,
      });
      for (const comment of fullPost?.comments ?? []) {
        if (
          comment.author.id === "user-1" &&
          comment.author.name !== "Alice Renamed"
        ) {
          staleComments.push(comment.id);
        }
      }
    }
    expect(staleComments).toEqual([]);
  });

  it("watchQuery 在改名后自动推送新结果，无需整页重载", async () => {
    const server = createMockServer();
    const client = createCommunityClient({
      link: createCommunityMockLink(server),
    });

    const seenNames: string[] = [];
    const subscription = client.watchQuery({ query: FEED_QUERY }).subscribe({
      next: (result) => {
        const firstName = result.data?.feed?.[0]?.author?.name;
        if (firstName) {
          seenNames.push(firstName);
        }
      },
    });

    await client.mutate({
      mutation: RENAME_PROFILE_MUTATION,
      variables: { userId: "user-1", name: "Bob Renamed" },
    });

    // 第一次是初始名字，mutation 写入后 watcher 被同一次缓存变更驱动
    expect(seenNames[0]).toBe("User 1");
    expect(seenNames).toContain("Bob Renamed");
    expect(seenNames[seenNames.length - 1]).toBe("Bob Renamed");
    subscription.unsubscribe();
  });

  it("头衔字段以 User 实体为准：评论区与个人页读到同一个 role", async () => {
    const server = createMockServer();
    const client = createCommunityClient({
      link: createCommunityMockLink(server),
    });

    await client.query({ query: FEED_QUERY });
    const userIndex = 1; // user-2 是普通 Member
    const userId = `user-${userIndex + 1}`;
    await client.query({
      query: PROFILE_QUERY,
      variables: { userId },
    });

    const profileUser = client.cache.readFragment<{
      name: string;
      role: string;
    }>({
      id: `User:${userId}`,
      fragment: gql`
        fragment UserRole on User {
          name
          role
        }
      `,
    });

    // 找到一条该用户的评论，比对 role 与个人页完全一致
    const stored = client.cache.extract() as NormalizedCacheObject &
      Record<string, { author?: { __ref?: string } } | undefined>;
    const commentKey = Object.keys(stored).find((key) => {
      const comment = stored[key] as
        | { author?: { __ref?: string } }
        | undefined;
      return (
        key.startsWith("Comment:") &&
        comment?.author?.__ref === `User:${userId}`
      );
    });
    expect(commentKey).toBeDefined();
    const commentUser = client.cache.readFragment<{ role: string }>({
      id: `User:${userId}`,
      fragment: gql`
        fragment RoleOnly on User {
          role
        }
      `,
    });
    expect(commentUser?.role).toBe(profileUser?.role);
    expect(profileUser?.role).toBe("Member");
  });

  it("改名不影响其他用户，50 个实体保持独立", async () => {
    const server = createMockServer();
    const client = createCommunityClient({
      link: createCommunityMockLink(server),
    });

    await client.query({ query: FEED_QUERY });
    await client.mutate({
      mutation: RENAME_PROFILE_MUTATION,
      variables: { userId: "user-1", name: "Only User One Changes" },
    });

    const userKeys = Object.keys(
      client.cache.extract() as NormalizedCacheObject
    ).filter((key) => key.startsWith("User:"));
    expect(userKeys).toHaveLength(USER_COUNT);
    expect(server.getUser("user-2")?.name).toBe("User 2");
  });
});
