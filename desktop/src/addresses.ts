// Where friends on the same Wi-Fi can find this computer.
import { networkInterfaces } from 'node:os';

/** Adapters of virtual machines and the like: nobody can join through them. */
const VIRTUAL = /vethernet|virtual|vmware|vbox|docker|wsl|hyper-v|^br-|^veth|loopback/i;

/** This computer's addresses in its networks, the likeliest one first. */
export function addresses(all = networkInterfaces()): string[] {
  const found = Object.entries(all).flatMap(([name, list]) => (list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => ({ address: a.address, rank: (VIRTUAL.test(name) ? 10 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : 2) })));
  return found.sort((a, b) => a.rank - b.rank).map((a) => a.address);
}
