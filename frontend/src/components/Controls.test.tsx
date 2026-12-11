import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Preset } from '../api'
import Controls, { type ControlsProps, type ControlsState } from './Controls'

const presets: Preset[] = [
  { id: 'blues-f', name: 'Jazz Blues', default_key: 'F', bars_count: 12 },
  { id: 'rhythm-bb', name: 'Rhythm Changes', default_key: 'Bb', bars_count: 32 },
]

const state: ControlsState = {
  presetId: 'blues-f',
  keyName: 'F',
  tempo: 160,
  choruses: 3,
  loop: false,
  bassVolume: 80,
  drumVolume: 60,
  bassMuted: false,
  drumsMuted: false,
}

function setup(overrides: Partial<ControlsProps> = {}, stateOverrides: Partial<ControlsState> = {}) {
  const props: ControlsProps = {
    presets,
    state: { ...state, ...stateOverrides },
    playing: false,
    loading: false,
    onChange: vi.fn(),
    onPlay: vi.fn(),
    onStop: vi.fn(),
    ...overrides,
  }
  render(<Controls {...props} />)
  return props
}

describe('Controls', () => {
  it('lists presets in the tune select', () => {
    setup()
    const options = screen.getAllByRole('option', { name: /bars\)/ })
    expect(options.map((o) => o.textContent)).toEqual(['Jazz Blues (12 bars)', 'Rhythm Changes (32 bars)'])
  })

  it('choosing a tune also resets the key to its default', async () => {
    const props = setup()
    await userEvent.selectOptions(screen.getByLabelText('Tune'), 'rhythm-bb')
    expect(props.onChange).toHaveBeenCalledWith({ presetId: 'rhythm-bb', keyName: 'Bb' })
  })

  it('offers all 12 keys', async () => {
    const props = setup()
    const select = screen.getByLabelText('Key')
    expect(select.querySelectorAll('option')).toHaveLength(12)
    await userEvent.selectOptions(select, 'Eb')
    expect(props.onChange).toHaveBeenCalledWith({ keyName: 'Eb' })
  })

  it('shows and changes the tempo', () => {
    const props = setup()
    expect(screen.getByText('160 BPM')).toBeInTheDocument()
    const slider = screen.getByRole('slider', { name: 'Tempo' })
    expect(slider).toHaveAttribute('min', '60')
    expect(slider).toHaveAttribute('max', '300')
    fireEvent.change(slider, { target: { value: '220' } })
    expect(props.onChange).toHaveBeenCalledWith({ tempo: 220 })
  })

  it('changes and clamps the chorus count', () => {
    const props = setup()
    const input = screen.getByLabelText('Choruses')
    fireEvent.change(input, { target: { value: '5' } })
    expect(props.onChange).toHaveBeenLastCalledWith({ choruses: 5 })
    fireEvent.change(input, { target: { value: '99' } })
    expect(props.onChange).toHaveBeenLastCalledWith({ choruses: 16 })
  })

  it('toggles loop forever, which disables the chorus count', async () => {
    const props = setup()
    await userEvent.click(screen.getByLabelText('Loop forever'))
    expect(props.onChange).toHaveBeenCalledWith({ loop: true })
  })

  it('disables the chorus count when looping', () => {
    setup({}, { loop: true })
    expect(screen.getByLabelText('Choruses')).toBeDisabled()
  })

  it('changes volumes', () => {
    const props = setup()
    fireEvent.change(screen.getByLabelText('Bass volume'), { target: { value: '30' } })
    expect(props.onChange).toHaveBeenCalledWith({ bassVolume: 30 })
    fireEvent.change(screen.getByLabelText('Drums volume'), { target: { value: '10' } })
    expect(props.onChange).toHaveBeenCalledWith({ drumVolume: 10 })
  })

  it('toggles mutes', async () => {
    const props = setup({}, { drumsMuted: true })
    await userEvent.click(screen.getByRole('button', { name: 'Mute bass' }))
    expect(props.onChange).toHaveBeenCalledWith({ bassMuted: true })
    const drums = screen.getByRole('button', { name: 'Mute drums' })
    expect(drums).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(drums)
    expect(props.onChange).toHaveBeenCalledWith({ drumsMuted: false })
  })

  it('Play calls onPlay', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(props.onPlay).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
  })

  it('shows Stop while playing', async () => {
    const props = setup({ playing: true })
    expect(screen.queryByRole('button', { name: 'Play' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(props.onStop).toHaveBeenCalled()
  })

  it('disables Play while loading', () => {
    setup({ loading: true })
    expect(screen.getByRole('button', { name: /loading/i })).toBeDisabled()
  })
})
