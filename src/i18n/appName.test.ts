import { describe, expect, it } from 'vitest'
import enRaw from './en.json?raw'
import indexHtml from '../../index.html?raw'
import viteConfig from '../../vite.config.ts?raw'
import iconSvg from '../../brand/icon.svg?raw'

const en = JSON.parse(enRaw) as { title: string }

describe('app name is Wave', () => {
  it('index.html uses Wave for the page title and home screen name', () => {
    expect(indexHtml).toMatch(/<title>Wave<\/title>/)
    expect(indexHtml).toMatch(/<meta name="apple-mobile-web-app-title" content="Wave"/)
    expect(indexHtml).toMatch(/<meta property="og:title" content="Wave"/)
  })

  it('vite.config.ts manifest uses Wave for name and short_name', () => {
    expect(viteConfig).toMatch(/name:\s*'Wave'/)
    expect(viteConfig).toMatch(/short_name:\s*'Wave'/)
  })

  it('en.json title is Wave', () => {
    expect(en.title).toBe('Wave')
  })

  it('no "Game Cam" remains in index.html, vite.config.ts or en.json', () => {
    expect(indexHtml).not.toContain('Game Cam')
    expect(viteConfig).not.toContain('Game Cam')
    expect(enRaw).not.toContain('Game Cam')
  })

  it('sharing details do not point at the original author site', () => {
    expect(indexHtml).not.toMatch(/workers\.dev|eyrockscript/)
  })

  it('brand/icon.svg contains the approved W-shaped stroke path', () => {
    expect(iconSvg).toContain('M168 372')
  })
})
