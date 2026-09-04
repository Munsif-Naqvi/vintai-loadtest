'use client'

import { useActionState, useId, useRef } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { uploadAvatar } from '../actions/upload-avatar'
import { removeAvatar } from '../actions/remove-avatar'
import type { ProfileUpdateResult } from '../types'

interface AvatarSectionProps {
  avatarUrl: string | null
  displayName: string | null
}

function getInitials(name: string | null): string {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  const initials = parts.length >= 2 ? parts[0][0] + parts[1][0] : name.slice(0, 2)
  return initials.toUpperCase()
}

// Two independent Server Actions (upload, remove) behind one section —
// each gets its own useActionState so a failure in one never clobbers
// the other's state. The upload control follows the exact same
// accessible-label-wrapping-a-hidden-input pattern as
// UploadListingMediaForm (select a file -> auto-submit immediately),
// just sized for a single small avatar control instead of a full
// dropzone.
export function AvatarSection({ avatarUrl, displayName }: AvatarSectionProps) {
  const [uploadState, uploadFormAction, isUploading] = useActionState<
    ProfileUpdateResult | null,
    FormData
  >(uploadAvatar, null)
  const [removeState, removeFormAction, isRemoving] = useActionState<
    ProfileUpdateResult | null,
    FormData
  >(removeAvatar, null)

  const formRef = useRef<HTMLFormElement>(null)
  const inputId = useId()
  const isPending = isUploading || isRemoving

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <div className="bg-sidebar-primary text-sidebar-primary-foreground flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full text-lg font-bold">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            getInitials(displayName)
          )}
        </div>

        <div className="flex flex-col items-start gap-2">
          <form ref={formRef} action={uploadFormAction}>
            <label
              htmlFor={inputId}
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'w-fit cursor-pointer',
              })}
            >
              {isUploading ? 'Uploading…' : avatarUrl ? 'Change avatar' : 'Upload avatar'}
              <input
                id={inputId}
                name="file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                required
                disabled={isPending}
                className="sr-only"
                onChange={(event) => {
                  if (event.target.files && event.target.files.length > 0) {
                    formRef.current?.requestSubmit()
                  }
                }}
              />
            </label>
          </form>

          {avatarUrl && (
            <form action={removeFormAction}>
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                disabled={isPending}
                className="text-destructive w-fit"
              >
                {isRemoving ? 'Removing…' : 'Remove avatar'}
              </Button>
            </form>
          )}
        </div>
      </div>

      <p className="text-muted-foreground text-xs">JPEG, PNG, or WEBP. Max 5MB.</p>

      {uploadState?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {uploadState.error}
        </p>
      )}
      {removeState?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {removeState.error}
        </p>
      )}
    </div>
  )
}
