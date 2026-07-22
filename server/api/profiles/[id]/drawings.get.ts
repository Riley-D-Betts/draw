export default defineEventHandler((event) => {
  const id = assertId(getRouterParam(event, 'id'), 'profile id')
  return listDrawings(id)
})
