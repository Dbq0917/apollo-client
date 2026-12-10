import { gql } from "@apollo/client";
import type { NormalizedCacheObject } from "../../cache/inmemory/types.js";

import {
  COMMENTS_PER_POST,
  FEED_QUERY,
  POST_COUNT,
  POST_DETAIL_QUERY,
  USER_COUNT,
  countCacheObjects,
  createCommunityCache,
  createCommunityClient,
  createCommunityMockLink,
  createMockServer,
  measureCacheBytes,
} from "../index.js";
import {
  countLogicalObjects,
  createLegacyInlineCache,
  seedLegacyFeedCache,
} from "../legacyInlineCache.js";

describe("社区缓存归一化", () => {
  it("动态作者、评论作者、个人页用户共享同一个 User 实体", async () => {
    const server = createMockServer();
    const client = createCommunityClient({
      link: createCommunityMockLink(server),
    });

    await client.query({ query: FEED_QUERY });

    expect(client.cache.identify({ __typename: "User", id: "user-1" })).toBe(
      "User:user-1"
    );

    const stored = client.cache.extract() as NormalizedCacheObject &
      Record<string, Record<string, unknown>>;
    expect(stored["Post:post-1"].author).toEqual({
      __ref: "User:user-1",
    });
    expect(stored["Comment:post-1-comment-1"].author).toEqual({
      __ref: "User:user-1",
    });

    const userEntities = Object.keys(stored).filter((key) =>
      key.startsWith("User:")
    );
    expect(userEntities).toHaveLength(USER_COUNT);
  });

  it("修复前的内联缓存把 300+50 场景膨胀成 601 个逻辑对象", () => {
    const server = createMockServer();
    const legacyCache = createLegacyInlineCache();
    seedLegacyFeedCache(legacyCache, server.posts);

    // 题目实测口径：300 条动态 + 50 个用户，旧缓存有 601 个对象
    expect(countLogicalObjects(legacyCache.extract())).toBe(
      POST_COUNT + // 300 个 Post
        POST_COUNT + // 300 份内联 User 副本（每个 Post 一份）
        1 // ROOT_QUERY
    );

    // 顶层 key 只有 Post + ROOT_QUERY，User 根本没有独立实体
    const topLevelKeys = Object.keys(legacyCache.extract());
    expect(topLevelKeys).toHaveLength(POST_COUNT + 1);
    expect(topLevelKeys.filter((key) => key.startsWith("User:"))).toHaveLength(
      0
    );
  });

  it("归一化后同口径对象数为 351，落在服务端基线的 1.2 倍以内", () => {
    const server = createMockServer();
    const cache = createCommunityCache();
    cache.writeQuery({
      query: gql`
        query {
          feed {
            id
            title
            body
            createdAt
            author {
              id
              name
              role
              avatarUrl
              email
            }
          }
        }
      `,
      data: {
        feed: server.posts.map((post) => ({
          __typename: "Post",
          id: post.id,
          title: post.title,
          body: post.body,
          createdAt: post.createdAt,
          author: post.author,
        })),
      },
    });

    const serverBaseline = POST_COUNT + USER_COUNT + 1; // 351
    const objectCount = countCacheObjects(cache);
    expect(objectCount).toBe(serverBaseline);
    expect(objectCount).toBeLessThanOrEqual(Math.ceil(serverBaseline * 1.2));
  });

  it("完整动态流（含评论）里 User 实体依旧只有 50 个", async () => {
    const server = createMockServer();
    const client = createCommunityClient({
      link: createCommunityMockLink(server),
    });

    await client.query({ query: FEED_QUERY });

    const stored = client.cache.extract() as NormalizedCacheObject;
    expect(
      Object.keys(stored).filter((key) => key.startsWith("User:"))
    ).toHaveLength(USER_COUNT);
    expect(
      Object.keys(stored).filter((key) => key.startsWith("Comment:"))
    ).toHaveLength(POST_COUNT * COMMENTS_PER_POST);
    expect(
      Object.keys(stored).filter((key) => key.startsWith("Post:"))
    ).toHaveLength(POST_COUNT);
  });

  it("详情页把头像和邮箱合并进同一 User 实体，不产生副本", async () => {
    const server = createMockServer();
    const client = createCommunityClient({
      link: createCommunityMockLink(server),
    });

    await client.query({ query: FEED_QUERY });
    await client.query({
      query: POST_DETAIL_QUERY,
      variables: { postId: "post-1" },
    });

    expect(
      Object.keys(client.cache.extract() as NormalizedCacheObject).filter(
        (key) => key.startsWith("User:")
      )
    ).toHaveLength(USER_COUNT);

    const userOne = client.cache.readFragment<{
      name: string;
      avatarUrl: string;
      email: string;
    }>({
      id: "User:user-1",
      fragment: gql`
        fragment UserDetail on User {
          name
          avatarUrl
          email
        }
      `,
    });
    expect(userOne).toEqual({
      __typename: "User",
      name: "User 1",
      avatarUrl: "https://cdn.example.test/avatars/user-1.png",
      email: "user-1@example.test",
    });
  });

  it("归一化缓存体积显著小于内联副本方案", () => {
    const server = createMockServer();

    const legacyCache = createLegacyInlineCache();
    seedLegacyFeedCache(legacyCache, server.posts);
    const legacyBytes = measureCacheBytes(legacyCache);

    const normalizedCache = createCommunityCache();
    normalizedCache.writeQuery({
      query: gql`
        query {
          feed {
            id
            title
            body
            createdAt
            author {
              id
              name
              role
              avatarUrl
              email
            }
          }
        }
      `,
      data: {
        feed: server.posts.map((post) => ({
          __typename: "Post",
          id: post.id,
          title: post.title,
          body: post.body,
          createdAt: post.createdAt,
          author: post.author,
        })),
      },
    });
    const normalizedBytes = measureCacheBytes(normalizedCache);

    // 同形状数据下归一化用 __ref 替代 300 份完整 User 副本，
    // 体积必须明显更小（阈值 0.85，给字段长度差异留余量）。
    expect(normalizedBytes).toBeLessThan(legacyBytes * 0.85);
  });
});
