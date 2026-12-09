import { API_BASE_URL } from '../config';

export function accountKey(user, baseUrl = API_BASE_URL) {
  if (!user) return '';
  const id = user.id || user.email;
  if (!id) return '';
  return `${baseUrl}|${id}`;
}
