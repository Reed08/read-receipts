// The playable demo: the app's own slides on its made-up demo data.
import { mount } from 'svelte'
import '../styles.css'
import Demo from './Demo.svelte'

const target = document.getElementById('demo')!
const download = target.dataset.download ?? null
target.replaceChildren()
mount(Demo, { target, props: { download } })
