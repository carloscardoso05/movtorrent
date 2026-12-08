import { sha1 } from '@noble/hashes/legacy.js'

function toBytes(data: BufferSource): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  throw new TypeError('BufferSource inválido para o hash')
}

/**
 * On an insecure LAN origin (plain http://192.168.x.x) browsers do not expose
 * crypto.subtle. WebTorrent needs SHA-1 to build and verify torrent pieces, so
 * we install a small JavaScript fallback instead of forcing the demo through a
 * self-signed HTTPS certificate. Secure origins keep using the native WebCrypto.
 */
function installSHA1Fallback() {
  const cryptoObject = globalThis.crypto as Crypto | undefined
  if (!cryptoObject) return
  const nativeSubtle = (cryptoObject as Crypto & { subtle?: SubtleCrypto }).subtle
  if (nativeSubtle) {
    const nativeDigest = (nativeSubtle as { digest?: unknown }).digest
    if (typeof nativeDigest === 'function') return
  }

  const digest = async (algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> => {
    const name = (typeof algorithm === 'string' ? algorithm : algorithm.name).toLowerCase().replace(/-/g, '')
    if (name !== 'sha1') {
      throw new Error(`Algoritmo de hash não suportado fora de HTTPS: ${name}`)
    }
    const hash = sha1(toBytes(data))
    return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength) as ArrayBuffer
  }

  const subtle = (nativeSubtle ?? {}) as SubtleCrypto
  try {
    Object.defineProperty(subtle, 'digest', { value: digest, configurable: true })
    Object.defineProperty(cryptoObject, 'subtle', { value: subtle, configurable: true })
    console.info('[movtorrent] SHA-1 em JavaScript (origem HTTP sem crypto.subtle)')
  } catch (error) {
    console.warn('[movtorrent] não foi possível instalar o fallback de SHA-1', error)
  }
}

installSHA1Fallback()
