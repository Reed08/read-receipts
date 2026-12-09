import { describe, expect, it } from 'vitest'
import { demoStats } from '../stats/demo'
import { ExportError, exportVideo } from './exporter'

describe('exportVideo', () => {
  it('explains when there are no slides to export, before touching the encoder', async () => {
    await expect(exportVideo({ stats: demoStats(), slides: [] })).rejects.toThrow(ExportError)
    await expect(exportVideo({ stats: demoStats(), slides: [] })).rejects.toThrow(/nothing to put in the video/)
  })
})
