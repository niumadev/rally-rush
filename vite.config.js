import { defineConfig } from 'vite'
import { attachRooms } from './server/rooms.js'
function connect({ httpServer }) {
  if (httpServer) attachRooms(httpServer)
}
export default defineConfig({
  plugins: [{ name: 'rally-rush-rooms', configureServer: connect, configurePreviewServer: connect }],
})
