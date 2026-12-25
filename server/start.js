import { createServer } from 'node:http'
import sirv from 'sirv'
import { attachRooms } from './rooms.js'
import { RoomMetrics, publish, viewer } from './telemetry.js'

const metrics = process.env.RALLY_MONITOR === '1' ? new RoomMetrics() : null

const files = sirv('dist', { etag: true })
const server = createServer((request, response) => {
  response.setHeader('Cache-Control', 'no-cache')
  if (metrics && viewer(request, response)) return
  files(request, response)
})
server.on('upgrade', (req, socket) => {
  if (req.url.split('?')[0] !== '/play') socket.destroy()
})
attachRooms(server, metrics)
if (metrics) server.once('close', publish(metrics))
server.listen(Number(process.env.PORT || 4174), '127.0.0.1', () => {
  console.log('Rally Rush http://127.0.0.1:' + server.address().port)
})
