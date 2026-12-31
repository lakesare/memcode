// [claude comment] the columns of a user that anyone may see - never send a whole user row (email, password hash, oauth id)
const publicUserColumns = ['user.id', 'user.username', 'user.avatarUrl', 'user.createdAt'];

const publicUserJson = `json_build_object('id', "user".id, 'username', "user".username, 'avatar_url', "user".avatar_url, 'created_at', "user".created_at)`;

export { publicUserColumns, publicUserJson };
