import type { APIRequestContext } from '@playwright/test'
import { ZONE } from './moments'

// The origin the API accepts writes from (LOCAL_SIGN_IN_ORIGIN in the config).
const ORIGIN = 'http://localhost:5174'

/** A write as the app sends it: from the app's origin, with the phone's zone. The moment comes
 * from the context's `X-E2E-Now`, which `at` sets. */
export async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const response = await request[method](path, { data, headers: { Origin: ORIGIN, 'X-Time-Zone': ZONE } })
  if (!response.ok()) {
    throw new Error(`${method.toUpperCase()} ${path}: ${response.status()} ${await response.text()}`)
  }
  return response
}

/** A read as the app sends it. */
export async function read<T>(request: APIRequestContext, path: string): Promise<T> {
  const response = await request.get(path, { headers: { 'X-Time-Zone': ZONE } })
  if (!response.ok()) throw new Error(`GET ${path}: ${response.status()} ${await response.text()}`)
  return (await response.json()) as T
}
