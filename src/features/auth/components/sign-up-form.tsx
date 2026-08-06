import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Label } from '@/src/components/ui/label'

// Presentational only: no onSubmit handler, no client state, no wiring to
// the sign-up server action or validation schema yet. Native radio inputs
// are used for role selection so this component doesn't need to be a
// Client Component.
export function SignUpForm() {
  return (
    <form className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">I am signing up as a</legend>

        <div className="flex items-center gap-2">
          <input
            id="role-supplier"
            name="role"
            type="radio"
            value="Supplier"
            defaultChecked
            className="h-4 w-4"
          />
          <Label htmlFor="role-supplier" className="font-normal">
            Supplier
          </Label>
        </div>

        <div className="flex items-center gap-2">
          <input
            id="role-reseller"
            name="role"
            type="radio"
            value="Reseller"
            className="h-4 w-4"
          />
          <Label htmlFor="role-reseller" className="font-normal">
            Reseller
          </Label>
        </div>
      </fieldset>

      <Button type="submit">Sign up</Button>
    </form>
  )
}