import { gql } from "@apollo/client";

import {
  FEED_QUERY,
  PROFILE_QUERY,
  RENAME_PROFILE_MUTATION,
  createCommunityClient,
  createCommunityMockLink,
  createMockServer,
} from "../index.js";
import {
  createLegacyInlineCache,
  seedLegacyFeedCache,
} from "../legacyInlineCache.js";

/**
 * 这组测试把修复前的故障现象固化成回归基线：
 * 只要这些断言开始失败，说明有人把归一化策略改回了内联副本。
 */
describe("旧实现故障复现（回归基线）", () => {
  it("内联缓存里改名无法同步到动态卡片：必须整页重载才能看到新名字", () => {
    const server = createMockServer();
    const cache = createLegacyInlineCache();
    seedLegacyFeedCache(cache, server.posts);

    // 模拟个人页改名 mutation 返回了更新后的 User，直接写进缓存
    const renamedUser = server.renameProfile("user-1", "Alice Renamed");
    cache.writeQuery({
      query: PROFILE_QUERY,
      variables: { userId: "user-1" },
      data: { user: renamedUser },
    });

    const profile = cache.readQuery<{ user: { name: string } }>({
      query: PROFILE_QUERY,
      variables: { userId: "user-1" },
    });
    // 个人页确实是新名字（接口回 200，个人页刷新正常）
    expect(profile?.user.name).toBe("Alice Renamed");

    // 但动态卡片里内联的那份 User 副本还是旧名字 —— 这就是用户看到的 bug
    const postOne = cache.readFragment<{
      author: { id: string; name: string };
    }>({
      id: "Post:post-1",
      fragment: gql`
        fragment PostAuthor on Post {
          author {
            id
            name
          }
        }
      `,
    });
    expect(postOne?.author.id).toBe("user-1");
    expect(postOne?.author.name).toBe("User 1");
    expect(postOne?.author.name).not.toBe("Alice Renamed");
  });

  it("同一个用户在旧缓存里存在多份互不同步的副本", () => {
    const server = createMockServer();
    const cache = createLegacyInlineCache();
    seedLegacyFeedCache(cache, server.posts);

    const stored = cache.extract() as Record<
      string,
      { author?: { id?: string; name?: string } }
    >;
    const userOneCopies = Object.values(stored)
      .filter((entry) => entry && entry.author?.id === "user-1")
      .map((entry) => entry.author?.name);

    // 凡是作者为 user-1 的 Post，各自持有一份独立副本
    expect(userOneCopies.length).toBeGreaterThan(1);
    expect(userOneCopies.every((name) => name === "User 1")).toBe(true);

    // mutation 文档在旧策略下同样无法按 User:<id> 定位实体
    expect(
      cache.identify({ __typename: "User", id: "user-1" })
    ).toBeUndefined();
  });

  it("对照：新缓存不存在该问题（mutation 结果按 User:id 原地更新）", async () => {
    const server = createMockServer();
    const client = createCommunityClient({
      link: createCommunityMockLink(server),
    });

    await client.query({ query: FEED_QUERY });
    await client.mutate({
      mutation: RENAME_PROFILE_MUTATION,
      variables: { userId: "user-1", name: "Alice Renamed" },
    });
    const postOne = client.cache.readFragment<{
      author: { name: string };
    }>({
      id: "Post:post-1",
      fragment: gql`
        fragment PostAuthor on Post {
          author {
            name
          }
        }
      `,
    });
    expect(postOne?.author.name).toBe("Alice Renamed");
  });
});
