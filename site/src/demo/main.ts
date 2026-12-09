// The playable demo: the app's own slides on its made-up demo data.
import { mount } from 'svelte'
import '../styles.css'
import Demo from './Demo.svelte'
import { replaceFallback } from './mount'

const target = document.getElementById('demo')!
const download = target.dataset.download ?? null
replaceFallback(target, (host) => mount(Demo, { target: host, props: { download } }))
