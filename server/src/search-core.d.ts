import type { GlobalSearchResult } from '../../src/api/search'
export function normalizeText(value: unknown): string
export function canonicalGame(value: unknown): string
export function isKnownGameQuery(value: unknown): boolean
export function matchesGame(actual: unknown, selected: unknown): boolean
export function normalizeFormats(values: unknown): string[]
export function marketKind(result: Partial<GlobalSearchResult>): 'free' | 'paid' | 'unknown'
export function formatPrice(result: Partial<GlobalSearchResult>): string
export function resultKey(result: Pick<GlobalSearchResult, 'sourceId' | 'sourceUrl'>): string
export function relevanceScore(result: Partial<GlobalSearchResult>, query: string): number
export function vehicleIdentity(value: unknown): string
export function vehicleQueryPlan(query: string): { normalized: string; tokens: string[]; brand: string; brandTerms: string[]; year: number | null; modelTerms: string[]; anchor: string | null; broadQuery: string; canBroaden: boolean }
export function keywordMatch(result: Partial<GlobalSearchResult>, query: string): { score: number; kind: string; matched: string[]; missing: string[] }
export function normalizeSearchResult(result: GlobalSearchResult, provider?: Record<string, unknown>): GlobalSearchResult | null
export function prepareResults(items: GlobalSearchResult[], query: string, provider?: Record<string, unknown>, limit?: number): GlobalSearchResult[]

export function isVehicleResult(result: Partial<GlobalSearchResult>): boolean
