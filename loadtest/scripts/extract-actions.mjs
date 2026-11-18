// Step 3: after "npm run build", records the Server Action ids of this
// build in loadtest/out/actions.json (ids change with every build).
import path from 'node:path'
import { LOADTEST_DIR, writeJson, fail } from '../lib/env.mjs'
import { readActionsFromBuild } from '../lib/http.mjs'

const NEEDED = [
  'registerLiveSessionViewer',
  'heartbeatLiveSessionViewer',
  'getLiveSessionViewerCount',
  'getPresentedListingDetails',
  'getUpcomingListingsForLiveSessionAction',
  'initiatePurchase',
]

const ids = readActionsFromBuild(path.resolve(LOADTEST_DIR, '..'))
const missing = NEEDED.filter((n) => !ids[n])
if (missing.length) fail(`The build has no Server Action named ${missing.join(', ')}. Has the app code changed?`)
writeJson('actions.json', ids)
console.log(`Saved ${Object.keys(ids).length} action ids to loadtest/out/actions.json`)
