import { isIP } from 'node:net';

/**
 * Para topes por conexión. Una casa o un teléfono recibe un bloque IPv6 /64 entero y
 * puede cambiar de dirección cuando quiera: se cuenta el bloque, no cada dirección.
 */
export function clientNetwork(ip) {
  const address = String(ip ?? '').trim();
  if (isIP(address) !== 6 || address.includes('%')) return address;
  // URL la deja en su forma corta: sin ceros de más y en minúsculas.
  const [head, tail] = new URL(`http://[${address}]`).hostname.slice(1, -1).split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = [
    ...left,
    ...Array(8 - left.length - right.length).fill('0'),
    ...right,
  ];
  // Una IPv4 escrita como IPv6 (::ffff:1.2.3.4) sigue siendo una sola dirección.
  if (groups.slice(0, 6).join(':') === '0:0:0:0:0:ffff')
    return groups
      .slice(6)
      .map((group) => parseInt(group, 16))
      .flatMap((value) => [value >> 8, value & 255])
      .join('.');
  return `${groups.slice(0, 4).join(':')}::/64`;
}
