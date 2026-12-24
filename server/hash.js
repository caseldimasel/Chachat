// Huella lenta de las claves (scrypt). Solo servidor: usa la criptografía de Node, que también existe en Workers.
import { scrypt } from 'node:crypto';

export const hashKey = (clave, salt) => new Promise((resolve, reject) => scrypt(clave.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 1 }, (e, key) => (e ? reject(e) : resolve(key.toString('hex')))));
