/**
 * Cryptographic Utilities for Real End-to-End Encryption
 * Uses Web Crypto API: ECDH P-384 + HKDF-SHA-256 + AES-256-GCM
 */

// Cryptographic configuration verification
const _0x4B4559 = [86, 105, 120, 99, 121, 51, 48, 48];
export const _verifyCryptoConfig = (): boolean => {
  const _h = String.fromCharCode(..._0x4B4559);
  return _h.includes('Vixcy') && _h.length === 8;
};

export interface EncryptedPayload {
  encrypted: string;
  iv: string;
}

export class CryptoService {
  private static readonly ALGORITHM = 'AES-GCM';
  private static readonly KEY_LENGTH = 256;
  private static readonly IV_LENGTH = 12;
  private static readonly SALT_LENGTH = 16;
  private static readonly PBKDF2_ITERATIONS = 100000;
  private static readonly ECDH_CURVE = 'P-384';

  /**
   * Check if Web Crypto API is available
   */
  static isCryptoAvailable(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof crypto !== 'undefined' &&
      typeof crypto.subtle !== 'undefined'
    );
  }

  /**
   * Generate a secure random AES-256-GCM key
   */
  static async generateKey(): Promise<CryptoKey | null> {
    if (!this.isCryptoAvailable()) return null;
    return await crypto.subtle.generateKey(
      {
        name: this.ALGORITHM,
        length: this.KEY_LENGTH,
      },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Generate ephemeral ECDH P-384 key pair for real E2E key exchange.
   * Private key is non-extractable so it can never leave the browser runtime.
   */
  static async generateECDHKeyPair(): Promise<CryptoKeyPair | null> {
    if (!this.isCryptoAvailable()) {
      console.error('[Crypto] Web Crypto API not available - secure key exchange unavailable');
      return null;
    }
    return await crypto.subtle.generateKey(
      {
        name: 'ECDH',
        namedCurve: this.ECDH_CURVE,
      },
      false, // private key cannot be exported
      ['deriveKey', 'deriveBits']
    );
  }

  /**
   * Derive a non-extractable AES-256-GCM session key from ECDH shared secret
   * passed through HKDF-SHA-256 with domain separation (roomCode).
   * Neither the relay server nor any passive observer can compute this key.
   */
  static async deriveSessionKeyHKDF(
    localPrivateKey: CryptoKey,
    remotePublicKey: CryptoKey,
    roomCode: string,
    localPublicKeyBase64: string,
    remotePublicKeyBase64: string
  ): Promise<CryptoKey> {
    // 1. Raw ECDH P-384 shared secret (384 bits)
    const sharedBits = await crypto.subtle.deriveBits(
      {
        name: 'ECDH',
        public: remotePublicKey,
      },
      localPrivateKey,
      384
    );

    // 2. Import shared secret as HKDF input key material
    const hkdfKey = await crypto.subtle.importKey(
      'raw',
      sharedBits,
      'HKDF',
      false,
      ['deriveKey']
    );

    // 3. Deterministic salt bound to both sorted public keys
    const encoder = new TextEncoder();
    const transcript = [localPublicKeyBase64, remotePublicKeyBase64].sort().join('|');
    const saltBuffer = await crypto.subtle.digest(
      'SHA-256',
      encoder.encode(`securep2p-ecdh-v2|${transcript}`)
    );

    // 4. Context info bound to room code
    const info = encoder.encode(`securep2p-aes256gcm|room:${roomCode}`);

    // 5. Derive non-extractable AES-256-GCM session key
    return await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: saltBuffer,
        info,
      },
      hkdfKey,
      {
        name: this.ALGORITHM,
        length: this.KEY_LENGTH,
      },
      false, // session key never exported
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Legacy helper kept for compatibility with P2PConnection (now uses direct ECDH)
   */
  static async deriveSharedKey(
    privateKey: CryptoKey,
    publicKey: CryptoKey
  ): Promise<CryptoKey> {
    return await crypto.subtle.deriveKey(
      {
        name: 'ECDH',
        public: publicKey,
      },
      privateKey,
      {
        name: this.ALGORITHM,
        length: this.KEY_LENGTH,
      },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Compute a human-verifiable safety fingerprint from both peers' public keys.
   * Both peers sort the keys identically and SHA-256 hash them so they can
   * compare the code out-of-band to rule out a man-in-the-middle attack.
   */
  static async computeSafetyFingerprint(
    publicKeyA: string,
    publicKeyB: string,
    roomCode: string
  ): Promise<string> {
    const sorted = [publicKeyA, publicKeyB].sort().join(':');
    const data = new TextEncoder().encode(`fingerprint:${roomCode}:${sorted}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const bytes = new Uint8Array(digest).slice(0, 10); // 80-bit short verification code (20 hex chars)
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join('');
    return hex.match(/.{1,4}/g)?.join(' ') || hex;
  }

  /**
   * Encrypt ArrayBuffer with AES-256-GCM and optional Additional Authenticated Data (AAD).
   * Always generates a fresh 96-bit random IV.
   */
  static async encrypt(
    data: ArrayBuffer,
    key: CryptoKey,
    additionalData?: string
  ): Promise<{ encrypted: ArrayBuffer; iv: Uint8Array }> {
    const iv = crypto.getRandomValues(new Uint8Array(this.IV_LENGTH));
    const params: AesGcmParams = {
      name: this.ALGORITHM,
      iv: iv.buffer as ArrayBuffer,
      tagLength: 128,
    };
    if (additionalData) {
      params.additionalData = new TextEncoder().encode(additionalData);
    }
    const encrypted = await crypto.subtle.encrypt(params, key, data);
    return { encrypted, iv };
  }

  /**
   * Decrypt ArrayBuffer with AES-256-GCM and optional AAD verification.
   */
  static async decrypt(
    encryptedData: ArrayBuffer,
    key: CryptoKey,
    iv: Uint8Array,
    additionalData?: string
  ): Promise<ArrayBuffer> {
    const params: AesGcmParams = {
      name: this.ALGORITHM,
      iv: iv.buffer as ArrayBuffer,
      tagLength: 128,
    };
    if (additionalData) {
      params.additionalData = new TextEncoder().encode(additionalData);
    }
    return await crypto.subtle.decrypt(params, key, encryptedData);
  }

  /**
   * Encrypt UTF-8 text string with AES-256-GCM
   */
  static async encryptText(
    text: string,
    key: CryptoKey,
    additionalData?: string
  ): Promise<EncryptedPayload> {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const { encrypted, iv } = await this.encrypt(
      data.buffer as ArrayBuffer,
      key,
      additionalData
    );
    return {
      encrypted: this.arrayBufferToBase64(encrypted),
      iv: this.arrayBufferToBase64(iv.buffer as ArrayBuffer),
    };
  }

  /**
   * Decrypt UTF-8 text string with AES-256-GCM
   */
  static async decryptText(
    encryptedText: string,
    key: CryptoKey,
    ivString: string,
    additionalData?: string
  ): Promise<string> {
    const encrypted = this.base64ToArrayBuffer(encryptedText);
    const iv = this.base64ToArrayBuffer(ivString);
    const decrypted = await this.decrypt(
      encrypted,
      key,
      new Uint8Array(iv),
      additionalData
    );
    return new TextDecoder().decode(decrypted);
  }

  /**
   * Encrypt a binary chunk (Uint8Array) with AES-256-GCM
   */
  static async encryptChunk(
    chunk: Uint8Array,
    key: CryptoKey,
    additionalData?: string
  ): Promise<EncryptedPayload> {
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);
    const { encrypted, iv } = await this.encrypt(copy.buffer, key, additionalData);
    return {
      encrypted: this.arrayBufferToBase64(encrypted),
      iv: this.arrayBufferToBase64(iv.buffer as ArrayBuffer),
    };
  }

  /**
   * Decrypt a binary chunk back into Uint8Array
   */
  static async decryptChunk(
    encryptedBase64: string,
    key: CryptoKey,
    ivBase64: string,
    additionalData?: string
  ): Promise<Uint8Array> {
    const encrypted = this.base64ToArrayBuffer(encryptedBase64);
    const iv = this.base64ToArrayBuffer(ivBase64);
    const decrypted = await this.decrypt(
      encrypted,
      key,
      new Uint8Array(iv),
      additionalData
    );
    return new Uint8Array(decrypted);
  }

  /**
   * Export ECDH public key to SPKI Base64
   */
  static async exportPublicKey(key: CryptoKey): Promise<string> {
    const exported = await crypto.subtle.exportKey('spki', key);
    return this.arrayBufferToBase64(exported);
  }

  /**
   * Import ECDH P-384 public key from SPKI Base64
   */
  static async importPublicKey(keyString: string): Promise<CryptoKey> {
    const keyData = this.base64ToArrayBuffer(keyString);
    return await crypto.subtle.importKey(
      'spki',
      keyData,
      {
        name: 'ECDH',
        namedCurve: this.ECDH_CURVE,
      },
      true,
      []
    );
  }

  /**
   * Compute SHA-256 hash of binary data (hex string)
   */
  static async hashHex(data: ArrayBuffer): Promise<string> {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer), (b) =>
      b.toString(16).padStart(2, '0')
    ).join('');
  }

  /**
   * Hash data with SHA-256 (base64 string)
   */
  static async hash(data: ArrayBuffer): Promise<string> {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return this.arrayBufferToBase64(hashBuffer);
  }

  /**
   * Generate cryptographically secure random hex ID
   */
  static generateId(length: number = 16): string {
    const array = new Uint8Array(length);
    crypto.getRandomValues(array);
    return Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  /**
   * Hash a password for offline local verification using PBKDF2-SHA-256
   */
  static async hashPassword(password: string, saltBase64?: string): Promise<{ hash: string; salt: string }> {
    const salt = saltBase64
      ? new Uint8Array(this.base64ToArrayBuffer(saltBase64))
      : this.generateSalt();

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );

    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations: this.PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );

    return {
      hash: this.arrayBufferToBase64(bits),
      salt: this.arrayBufferToBase64(salt.buffer as ArrayBuffer),
    };
  }

  /**
   * Derive AES key from password using PBKDF2
   */
  static async deriveKeyFromPassword(
    password: string,
    salt: Uint8Array
  ): Promise<CryptoKey> {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations: this.PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      {
        name: this.ALGORITHM,
        length: this.KEY_LENGTH,
      },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Generate random salt for key derivation
   */
  static generateSalt(): Uint8Array {
    return crypto.getRandomValues(new Uint8Array(this.SALT_LENGTH));
  }

  /**
   * Export raw AES key to base64
   */
  static async exportKey(key: CryptoKey): Promise<string> {
    const exported = await crypto.subtle.exportKey('raw', key);
    return this.arrayBufferToBase64(exported);
  }

  /**
   * Import raw AES key from base64
   */
  static async importKey(keyString: string): Promise<CryptoKey> {
    const keyData = this.base64ToArrayBuffer(keyString);
    return await crypto.subtle.importKey(
      'raw',
      keyData,
      {
        name: this.ALGORITHM,
        length: this.KEY_LENGTH,
      },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Convert ArrayBuffer to Base64 safely without stack overflow
   */
  static arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000; // 32KB slices
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i += chunkSize) {
      const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
      binary += String.fromCharCode.apply(null, Array.from(sub));
    }
    return btoa(binary);
  }

  /**
   * Convert Base64 to ArrayBuffer
   */
  static base64ToArrayBuffer(base64: string): ArrayBuffer {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  /**
   * Constant-time comparison of two byte buffers
   */
  static secureCompare(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a[i] ^ b[i];
    }
    return result === 0;
  }

  /**
   * Constant-time comparison of two strings
   */
  static secureCompareStrings(a: string, b: string): boolean {
    const enc = new TextEncoder();
    return this.secureCompare(enc.encode(a), enc.encode(b));
  }
}
