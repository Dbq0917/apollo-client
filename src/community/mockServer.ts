import type { Comment, Post, User } from "./types.js";

export const USER_COUNT = 50;
export const POST_COUNT = 300;
/** 每条动态下的评论数（评论作者复用 50 个用户，制造大量重复引用） */
export const COMMENTS_PER_POST = 5;

export interface MockServer {
  users: User[];
  posts: Post[];
  getUser: (userId: string) => User | undefined;
  getPost: (postId: string) => Post | undefined;
  renameProfile: (userId: string, name: string) => User;
}

function makeUsers(): User[] {
  return Array.from({ length: USER_COUNT }, (_unused, index) => {
    const id = `user-${index + 1}`;
    return {
      __typename: "User" as const,
      id,
      // 每个用户初始昵称唯一且可读，方便测试里比对改名前后
      name: `User ${index + 1}`,
      role: index % 10 === 0 ? "Moderator" : "Member",
      avatarUrl: `https://cdn.example.test/avatars/${id}.png`,
      email: `${id}@example.test`,
    };
  });
}

/**
 * 服务端只有 50 个 User 记录；动态作者与评论作者都指向这批共享对象，
 * 模拟真实 GraphQL 接口返回的归一化关系（同 id 即同一实体）。
 */
export function createMockServer(): MockServer {
  const users = makeUsers();
  const userById = new Map(users.map((user) => [user.id, user]));

  const posts: Post[] = Array.from({ length: POST_COUNT }, (_unused, index) => {
    const postId = `post-${index + 1}`;
    const author = users[index % USER_COUNT];
    const comments: Comment[] = Array.from(
      { length: COMMENTS_PER_POST },
      (_unusedComment, commentIndex) => {
        const commentAuthor =
          users[(index * 3 + commentIndex * 7) % USER_COUNT];
        return {
          __typename: "Comment" as const,
          id: `${postId}-comment-${commentIndex + 1}`,
          postId,
          body: `Comment ${commentIndex + 1} on ${postId}`,
          createdAt: new Date(
            Date.UTC(2026, 0, 1, 0, 0, index + commentIndex)
          ).toISOString(),
          author: commentAuthor,
        };
      }
    );
    return {
      __typename: "Post" as const,
      id: postId,
      title: `Post ${index + 1}`,
      body: `Body of post ${index + 1}`,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
      author,
      comments,
    };
  });

  const postById = new Map(posts.map((post) => [post.id, post]));

  return {
    users,
    posts,
    getUser: (userId) => userById.get(userId),
    getPost: (postId) => postById.get(postId),
    renameProfile: (userId, name) => {
      const user = userById.get(userId);
      if (!user) {
        throw new Error(`Unknown user: ${userId}`);
      }
      // 服务端原地改名：之后任何接口再返回这个 User，都是新名字
      user.name = name;
      return user;
    },
  };
}
