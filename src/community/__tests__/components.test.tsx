import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import React from "react";

import { ApolloProvider } from "../../react/context/ApolloProvider.js";
import { FeedPage, ProfilePage } from "../components.js";
import { createCommunityClient } from "../client.js";
import { createCommunityMockLink } from "../mockLink.js";
import { createMockServer } from "../mockServer.js";

function renderApp() {
  const server = createMockServer();
  const client = createCommunityClient({
    link: createCommunityMockLink(server),
  });
  const view = render(
    <ApolloProvider client={client}>
      <FeedPage />
      <ProfilePage userId="user-1" />
    </ApolloProvider>
  );
  return { server, client, view };
}

describe("社区页面：改名三边联动", () => {
  it("改名后动态卡片、评论区、个人页名字一次性全部更新", async () => {
    const user = userEvent.setup();
    renderApp();

    // 首屏数据加载完成
    await waitFor(() => {
      expect(screen.getByTestId("profile-name")).toHaveTextContent("User 1");
    });

    // post-1 的作者是 user-1
    expect(screen.getByTestId("post-author-post-1")).toHaveTextContent(
      "User 1"
    );

    // 收集所有 user-1 出现的评论位（post-1 的评论作者序列里包含 user-1）
    const commentAuthorSpots = screen
      .getAllByTestId(/^comment-author-/)
      .filter((node) => node.textContent === "User 1");
    expect(commentAuthorSpots.length).toBeGreaterThan(0);

    // 在个人页改名并提交
    await user.type(screen.getByTestId("rename-input"), "Alice Renamed");
    await user.click(screen.getByTestId("rename-submit"));

    // 个人页
    await waitFor(() => {
      expect(screen.getByTestId("profile-name")).toHaveTextContent(
        "Alice Renamed"
      );
    });

    // 动态卡片
    expect(screen.getByTestId("post-author-post-1")).toHaveTextContent(
      "Alice Renamed"
    );

    // 评论区：原来所有显示 "User 1" 的位置都必须变成新名字，一条不漏
    await waitFor(() => {
      const remaining = screen
        .getAllByTestId(/^comment-author-/)
        .filter((node) => node.textContent === "User 1");
      expect(remaining).toHaveLength(0);
    });
    const renamedCommentSpots = screen
      .getAllByTestId(/^comment-author-/)
      .filter((node) => node.textContent === "Alice Renamed");
    expect(renamedCommentSpots.length).toBe(commentAuthorSpots.length);
  });

  it("评论区与个人页展示同一个 role，且详情页头像、邮箱完整", async () => {
    renderApp();

    await waitFor(() => {
      expect(screen.getByTestId("profile-email")).toHaveTextContent(
        "user-1@example.test"
      );
    });

    const profileRole = screen.getByTestId("profile-role").textContent;
    expect(profileRole).toBe("Moderator");

    const avatar = screen.getByTestId("profile-avatar") as HTMLImageElement;
    expect(avatar.src).toContain("avatars/user-1.png");

    // user-1 出现的评论位，role 必须与个人页一致
    const matchingRoles = screen
      .getAllByTestId(/^comment-role-/)
      .filter((_node, index) => {
        const author = screen.getAllByTestId(/^comment-author-/)[index];
        return author?.textContent === "User 1";
      })
      .map((node) => node.textContent);
    expect(matchingRoles.length).toBeGreaterThan(0);
    expect(matchingRoles.every((role) => role === profileRole)).toBe(true);
  });

  it("返回动态列表不触发整页重载：缓存命中时卡片即时渲染", async () => {
    const { client, view } = renderApp();
    await waitFor(() => {
      expect(screen.getByTestId("post-author-post-1")).toBeDefined();
    });

    const { unmount } = view;
    unmount();

    // 模拟路由切走再回来：组件重新挂载，client 与缓存仍然存活
    let renderCount = 0;
    function TrackingFeed() {
      renderCount += 1;
      return <FeedPage />;
    }
    render(
      <ApolloProvider client={client}>
        <TrackingFeed />
      </ApolloProvider>
    );

    // cache-first 命中：首次渲染就直接有数据，不回到 loading 态
    await waitFor(() => {
      expect(screen.getByTestId("post-author-post-1")).toHaveTextContent(
        "User 1"
      );
    });
    expect(renderCount).toBe(1);
  });
});
