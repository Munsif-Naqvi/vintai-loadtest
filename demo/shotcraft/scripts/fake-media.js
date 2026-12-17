// Injected into the supplier's page for the tutorial capture: a simulated
// camera (photos of a jacket drawn into a canvas stream) instead of a real
// webcam, and a stand-in WebRTC connection (no Cloudflare locally).
;(() => {
  const cams = __CAMS__
  const load = (n) => { const i = new Image(); i.src = cams[n]; return i }
  window.__camImg = load('front')
  window.__setCam = (n) => { window.__camImg = load(n) }
  const md = navigator.mediaDevices
  md.enumerateDevices = async () => [
    { kind: 'videoinput', deviceId: 'back', label: 'Back camera', groupId: 'a' },
    { kind: 'videoinput', deviceId: 'front', label: 'Front camera', groupId: 'b' },
    { kind: 'audioinput', deviceId: 'mic', label: 'Microphone', groupId: 'a' },
  ]
  md.getUserMedia = async () => {
    const c = document.createElement('canvas'); c.width = 720; c.height = 960
    const g = c.getContext('2d')
    const draw = () => {
      const im = window.__camImg
      if (im && im.complete) g.drawImage(im, 0, 0, c.width, c.height)
      setTimeout(draw, 33)
    }
    draw()
    const stream = c.captureStream(30)
    const ac = new AudioContext(); const dst = ac.createMediaStreamDestination()
    stream.addTrack(dst.stream.getAudioTracks()[0])
    return stream
  }
  class FakePC extends EventTarget {
    constructor() { super(); this.connectionState = 'new'; this.iceGatheringState = 'complete'; this.localDescription = null; this._s = [] }
    addTrack(track) { const s = { track, getParameters: () => ({ encodings: [{}] }), setParameters: async () => {} }; this._s.push(s); return s }
    getTransceivers() { return [] }
    getSenders() { return this._s }
    async createOffer() { return { type: 'offer', sdp: 'v=0\r\n' } }
    async setLocalDescription(d) { this.localDescription = d }
    async setRemoteDescription() { setTimeout(() => this._set('connected'), 300) }
    async getStats() { return new Map() }
    close() { this._set('closed') }
    _set(v) { this.connectionState = v; this.onconnectionstatechange?.(); this.dispatchEvent(new Event('connectionstatechange')) }
  }
  window.RTCPeerConnection = FakePC
})()
