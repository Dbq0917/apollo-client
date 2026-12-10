import { gql } from "@apollo/client";

import {
  FEED_QUERY,
  POST_COUNT,
  createCommunityCache,
  createCommunityClient,
  createCommunityMockLink,
  createMockServer,
} from "../index.js";
import type { FeedData } from "../types.js";

/**
 * 首屏性能口径：
 * - 冷启动 = 链路返回 + 归一化写入 + 首次读查询（真实网络往返另算，
 *   后台前端能控制的是拿到响应后的处理成本）；
 * - 缓存命中 = 路由返回列表时 cache-first 同步读缓存的成本，这是
 *   "退回动态列表"场景下决定体感的指标，要求压进 200ms，300ms 即失败。
 */
describe("首屏性能", () => {
  it("缓存命中的 feed 读取稳定在 200ms 以内", () => {
    const server = createMockServer();
    const cache = createCommunityCache();
    // 预热：等价于用户已经打开过一次列表
    cache.writeQuery({
      query: FEED_QUERY,
      data: { feed: server.posts },
    });

    const samples: number[] = [];
    for (let attempt = 0; attempt < 20; attempt++) {
      const start = performance.now();
      const result = cache.readQuery<{
        feed: { id: string; author: { name: string } }[];
      }>({ query: FEED_QUERY });
      const elapsed = performance.now() - start;
      samples.push(elapsed);
      expect(result?.feed).toHaveLength(server.posts.length);
    }

    const median = samples.sort((a, b) => a - b)[
      Math.floor(samples.length / 2)
    ];
    const worst = Math.max(...samples);

    // 硬性验收线
    expect(median).toBeLessThan(200);
    // 单次抖动也不允许越过 300ms 失败线
    expect(worst).toBeLessThan(300);
  });

  it("冷启动处理 300 条动态 + 1500 条评论的稳态耗时低于 300ms", async () => {
    // 每次迭代用全新 client，真实覆盖"链路返回 → 归一化写入 → 首次读取"
    // 完整冷路径；取中位数排除 JIT 编译与 GC 的偶发抖动。
    const samples: number[] = [];
    for (let attempt = 0; attempt < 7; attempt++) {
      const client = createCommunityClient({
        link: createCommunityMockLink(createMockServer()),
      });
      const start = performance.now();
      const result = await client.query({ query: FEED_QUERY });
      samples.push(performance.now() - start);
      expect(result.data?.feed).toHaveLength(POST_COUNT);
    }
    samples.sort((a, b) => a - b);
    const median = samples[Math.floor(samples.length / 2)];
    expect(median).toBeLessThan(300);
  });

  it("watchQuery 缓存命中同步交付首帧，不经过网络链路", async () => {
    const server = createMockServer();
    const client = createCommunityClient({
      link: createCommunityMockLink(server),
    });
    await client.query({ query: FEED_QUERY });

    const start = performance.now();
    const firstFeed = await new Promise<FeedData["feed"] | undefined>(
      (resolve) => {
        const subscription = client
          .watchQuery({ query: FEED_QUERY, fetchPolicy: "cache-first" })
          .subscribe((result) => {
            resolve(result.data?.feed as FeedData["feed"] | undefined);
            subscription.unsubscribe();
          });
      }
    );
    const elapsed = performance.now() - start;

    expect(firstFeed).toHaveLength(server.posts.length);
    expect(elapsed).toBeLessThan(200);
  });

  it("字段裁剪后列表查询不携带头像/邮箱，序列化负载更小", () => {
    const server = createMockServer();

    const leanCache = createCommunityCache();
    leanCache.writeQuery({
      query: FEED_QUERY,
      data: { feed: server.posts },
    });

    const heavyCache = createCommunityCache();
    heavyCache.writeQuery({
      query: gql`
        query HeavyFeed {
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
            comments {
              id
              postId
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
        }
      `,
      data: { feed: server.posts },
    });

    const leanBytes = JSON.stringify(leanCache.extract()).length;
    const heavyBytes = JSON.stringify(heavyCache.extract()).length;
    // 列表瘦身但详情页字段不受影响（另见 normalization 测试的合并断言）
    expect(leanBytes).toBeLessThan(heavyBytes);
  });
});
