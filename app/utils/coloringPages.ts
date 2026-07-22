export interface ColoringPage {
  id: string
  title: string
  src: string
}

/** Pages that ship with the app (public/coloring/). */
export const BUILTIN_PAGES: ColoringPage[] = [
  { id: 'builtin:cat', title: 'Cat', src: '/coloring/cat.svg' },
  { id: 'builtin:dog', title: 'Puppy', src: '/coloring/dog.svg' },
  { id: 'builtin:dinosaur', title: 'Dinosaur', src: '/coloring/dinosaur.svg' },
  { id: 'builtin:rocket', title: 'Rocket', src: '/coloring/rocket.svg' },
  { id: 'builtin:fish', title: 'Fish', src: '/coloring/fish.svg' },
  { id: 'builtin:butterfly', title: 'Butterfly', src: '/coloring/butterfly.svg' },
  { id: 'builtin:house', title: 'House', src: '/coloring/house.svg' },
  { id: 'builtin:tractor', title: 'Tractor', src: '/coloring/tractor.svg' },
  { id: 'builtin:unicorn', title: 'Unicorn', src: '/coloring/unicorn.svg' },
  { id: 'builtin:robot', title: 'Robot', src: '/coloring/robot.svg' },
]
