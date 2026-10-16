// users.avatar_url is writable by its owner (column grant in
// 20261016180000_security_hardening.sql), so it could hold any URL. Public
// pages only show it when it is the supplier's own file in the public
// `avatars` bucket, the only value uploadAvatar() ever writes
// (`<project>/storage/v1/object/public/avatars/<user id>/avatar?v=...`).
// Anything else is treated as "no avatar", so a public page never loads an
// image from an arbitrary host.
export function publicAvatarUrl(
  avatarUrl: string | null,
  supplierId: string,
  supabaseUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL
): string | null {
  if (!avatarUrl || !supabaseUrl) return null
  const prefix = `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/avatars/${supplierId}/`
  return avatarUrl.startsWith(prefix) && !avatarUrl.includes('..') ? avatarUrl : null
}
