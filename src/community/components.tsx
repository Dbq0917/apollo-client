import React, { useId, useState } from "react";

import { useFeed, useProfile, useRenameProfile } from "./hooks.js";
import type { Post, User } from "./types.js";

/**
 * 纯展示组件刻意保持轻量：首屏路径上没有多余的 memo/context 开销，
 * 性能测试（见 performance.test.ts）测量的是缓存读取到首次渲染的真实成本。
 */

export function FeedPage() {
  const { data, loading, error } = useFeed();
  if (loading) {
    return <div role="status">Loading feed…</div>;
  }
  if (error) {
    return <div role="alert">Failed to load feed</div>;
  }
  return (
    <section aria-label="feed">
      {data?.feed.map((post) => <PostCard key={post.id} post={post} />)}
    </section>
  );
}

export function PostCard({ post }: { post: Post }) {
  return (
    <article data-testid={`post-card-${post.id}`}>
      <h2>{post.title}</h2>
      <p>{post.body}</p>
      {/* 作者名直接读归一化 User；改名后这里自动刷新 */}
      <span data-testid={`post-author-${post.id}`}>{post.author.name}</span>
      <ul>
        {post.comments.map((comment) => (
          <li key={comment.id} data-testid={`comment-${comment.id}`}>
            <span data-testid={`comment-author-${comment.id}`}>
              {comment.author.name}
            </span>
            <span data-testid={`comment-role-${comment.id}`}>
              {comment.author.role}
            </span>
            <p>{comment.body}</p>
          </li>
        ))}
      </ul>
    </article>
  );
}

export function ProfilePage({ userId }: { userId: string }) {
  const { data, loading, error } = useProfile(userId);
  if (loading) {
    return <div role="status">Loading profile…</div>;
  }
  if (error || !data) {
    return <div role="alert">Failed to load profile</div>;
  }
  return <ProfileDetails user={data.user} />;
}

export function ProfileDetails({ user }: { user: User }) {
  return (
    <section aria-label="profile" data-testid="profile">
      <img data-testid="profile-avatar" src={user.avatarUrl} alt={user.name} />
      <span data-testid="profile-name">{user.name}</span>
      <span data-testid="profile-role">{user.role}</span>
      <span data-testid="profile-email">{user.email}</span>
      <RenameForm userId={user.id} />
    </section>
  );
}

export function RenameForm({ userId }: { userId: string }) {
  const [name, setName] = useState("");
  const [renameProfile, { loading }] = useRenameProfile();
  const inputId = useId();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) {
          return;
        }
        void renameProfile({ variables: { userId, name: name.trim() } });
      }}
    >
      <label htmlFor={inputId}>昵称</label>
      <input
        id={inputId}
        data-testid="rename-input"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <button type="submit" data-testid="rename-submit" disabled={loading}>
        保存
      </button>
    </form>
  );
}
