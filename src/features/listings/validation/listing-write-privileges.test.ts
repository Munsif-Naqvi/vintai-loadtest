import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createListingSchema } from './create-listing'

// Contract between the listing Server Actions and the column privileges
// clients get on public.listings
// (supabase/migrations/20261108130000_listings_column_privileges.sql).
// The database behaviour itself is verified against PostgreSQL by
// supabase/verification/listings_write_privileges.sql; this keeps the
// grants and the code from drifting apart (a new form field without a
// grant would fail at runtime, an extra grant would widen access).

const MIGRATIONS_DIR = join(process.cwd(), 'supabase', 'migrations')
const PRIVILEGES_MIGRATION = '20261108130000_listings_column_privileges.sql'

function migrationSql(name: string) {
  return readFileSync(join(MIGRATIONS_DIR, name), 'utf8').replace(/--.*$/gm, '')
}

function grantedColumns(sql: string, privilege: 'insert' | 'update'): string[] {
  const match = sql.match(new RegExp(`grant\\s+${privilege}\\s*\\(([^)]*)\\)\\s*on\\s+public\\.listings\\s+to\\s+authenticated`, 'i'))
  if (!match) throw new Error(`no column-level ${privilege} grant on public.listings`)
  return match[1].split(',').map((c) => c.trim()).sort()
}

// What the actions send: createListing inserts the validated form fields
// plus supplier_id (from the session) and status; updateListing updates the
// form fields plus status (auto-sync); publish/archive/restore send status.
const FORM_FIELDS = Object.keys(createListingSchema.shape)
const INSERTED = [...FORM_FIELDS, 'supplier_id', 'status'].sort()
const UPDATED = [...FORM_FIELDS, 'status'].sort()

describe('public.listings client write privileges', () => {
  const sql = migrationSql(PRIVILEGES_MIGRATION)

  it('grants INSERT on exactly the columns createListing writes', () => {
    expect(grantedColumns(sql, 'insert')).toEqual(INSERTED)
  })

  it('grants UPDATE on exactly the columns updateListing / publish / archive / restore write', () => {
    expect(grantedColumns(sql, 'update')).toEqual(UPDATED)
  })

  it('never grants writes to id, created_at or updated_at, and never UPDATE of supplier_id', () => {
    for (const column of ['id', 'created_at', 'updated_at']) {
      expect(grantedColumns(sql, 'insert')).not.toContain(column)
      expect(grantedColumns(sql, 'update')).not.toContain(column)
    }
    expect(grantedColumns(sql, 'update')).not.toContain('supplier_id')
  })

  it('revokes the table-wide INSERT/UPDATE (and surviving column grants) from the client roles first', () => {
    expect(sql).toMatch(/revoke\s+insert,\s*update\s+on\s+public\.listings\s+from\s+public,\s*anon,\s*authenticated/i)
    expect(sql).toMatch(/revoke insert \(%1\$I\), update \(%1\$I\) on public\.listings from public, anon, authenticated/)
  })

  it('no later migration grants table-wide INSERT or UPDATE on public.listings to a client role again', () => {
    const later = readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith('.sql') && name > PRIVILEGES_MIGRATION)
    for (const name of later) {
      expect(migrationSql(name)).not.toMatch(/grant\s+[^;(]*\b(insert|update|all)\b[^;(]*\s+on\s+(table\s+)?public\.listings\s+to\s+[^;]*\b(anon|authenticated|public)\b/i)
    }
  })
})
