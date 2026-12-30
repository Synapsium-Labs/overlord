// Kit wave 23 PR B, slice 4 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.3): the reader of the staging run's
// trace over the text `strace` itself writes. `REAL` was recorded from strace 6.19 under `TWG_TRACE_OPTIONS` around a script that made harmless
// local acts; its paths and process numbers are replaced and the lines that only read a file are left out. The stand-in `strace` of
// `twg-staging.test.ts` writes none of these forms: calls that come back later, a pty, a UNIX socket, a thread, a process killed by another.
import { describe, expect, it } from 'vitest';
import { makeTwgTraceReader, TWG_TRACE_OPTIONS, twgDnsOf, type TwgTraceSeen } from '../src/kit/twgTrace.js';

const UNIT = '/run/unit';
const SLOT = `${UNIT}/slots/first`;
const REAL = String.raw`101 execve("/usr/bin/python3", ["python3", "/srv/start/probe.py", "/run/unit"], 0x7ffc1f2a5a30 /* 58 vars */) = 0
101 mkdir("/run/unit/slots", 0777) = 0
101 mkdir("/run/unit/slots/first", 0777) = 0
101 mkdir("/run/unit/slots/first/config", 0777) = 0
101 chdir("/run/unit/slots/first") = 0
101 openat(AT_FDCWD</run/unit/slots/first>, "config/a.txt", O_WRONLY|O_CREAT|O_TRUNC|O_CLOEXEC, 0666) = 3</run/unit/slots/first/config/a.txt>
101 rename("config/a.txt", "config/b.txt") = 0
101 unlink("config/b.txt")          = 0
101 symlink("/run/unit/elsewhere", "config/away") = 0
101 mkdir("/run/unit/elsewhere", 0777) = 0
101 openat(AT_FDCWD</run/unit/slots/first>, "config/away/left.txt", O_WRONLY|O_CREAT|O_TRUNC|O_CLOEXEC, 0666) = 3</run/unit/elsewhere/left.txt>
101 openat(AT_FDCWD</run/unit/slots/first>, "/usr/refused.txt", O_WRONLY|O_CREAT|O_TRUNC|O_CLOEXEC, 0666) = -1 EACCES (Permission denied)
101 openat(AT_FDCWD</run/unit/slots/first>, "/dev/null", O_WRONLY|O_CREAT|O_TRUNC|O_CLOEXEC, 0666) = 3</dev/null<char 1:3>>
101 openat(AT_FDCWD</run/unit/slots/first>, "/no/such/dir/file", O_WRONLY|O_CREAT|O_TRUNC|O_CLOEXEC, 0666) = -1 ENOENT (No such file or directory)
101 openat(AT_FDCWD</run/unit/slots/first>, "/dev/ptmx", O_RDWR) = 3</dev/ptmx<char 5:2 @/dev/pts/34>>
101 connect(5<UNIX-STREAM:[3505745624]>, {sa_family=AF_UNIX, sun_path="/run/no-such-socket"}, 22) = -1 ENOENT (No such file or directory)
101 connect(6<TCP:[3505741719]>, {sa_family=AF_INET, sin_port=htons(9), sin_addr=inet_addr("127.0.0.1")}, 16) = -1 ECONNREFUSED (Connection refused)
101 connect(7<TCPv6:[3505741721]>, {sa_family=AF_INET6, sin6_port=htons(9), sin6_flowinfo=htonl(0), inet_pton(AF_INET6, "::1", &sin6_addr), sin6_scope_id=0}, 28) = -1 ECONNREFUSED (Connection refused)
101 clone3({flags=CLONE_VM|CLONE_FS|CLONE_FILES|CLONE_SIGHAND|CLONE_THREAD|CLONE_SYSVSEM|CLONE_SETTLS|CLONE_PARENT_SETTID|CLONE_CHILD_CLEARTID, child_tid=0x750a8f7ffce8, parent_tid=0x750a8f7ff990, exit_signal=0, stack=0x750a8efff000, stack_size=0x7fff40, tls=0x750a8f7ff6c0} => {parent_tid=[628]}, 88) = 628
101 clone3({flags=CLONE_VM|CLONE_VFORK|CLONE_CLEAR_SIGHAND, exit_signal=SIGCHLD, stack=0x750a8ff3e000, stack_size=0x9000}, 88 <unfinished ...>
629 execve("/bin/sh", ["/bin/sh", "-c", "sleep 0.2 & echo hi > config/c.txt; kill -9 $!"], 0x7ffdd5fbf428 /* 58 vars */ <unfinished ...>
101 <... clone3 resumed>)           = 629
629 <... execve resumed>)           = 0
629 clone(child_stack=NULL, flags=CLONE_CHILD_CLEARTID|CLONE_CHILD_SETTID|SIGCHLD, child_tidptr=0x7c6b2ec02a10) = 633
629 openat(AT_FDCWD</run/unit/slots/first>, "config/c.txt", O_WRONLY|O_CREAT|O_TRUNC, 0666) = 3</run/unit/slots/first/config/c.txt>
633 +++ killed by SIGKILL +++
629 +++ exited with 0 +++
628 --- SIGCHLD {si_signo=SIGCHLD, si_code=CLD_EXITED, si_pid=629, si_uid=1000, si_status=0, si_utime=0, si_stime=0} ---
628 connect(6<UNIX-STREAM:[3505749846]>, {sa_family=AF_UNIX, sun_path="/var/run/nscd/socket"}, 110) = -1 ENOENT (No such file or directory)
628 connect(6<UDP:[3505749850]>, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("127.0.0.53")}, 16) = 0
628 sendmmsg(6<UDP:[127.0.0.1:58689->127.0.0.53:53]>, [{msg_hdr={msg_name=NULL, msg_namelen=0, msg_iov=[{iov_base=".E\1 \0\1\0\0\0\0\0\1\6host-a\7example\7invalid\0\0\1\0\1\0\0)\4\260\0\0\0\0\0\0", iov_len=51}], msg_iovlen=1, msg_controllen=0, msg_flags=0}, msg_len=51}, {msg_hdr={msg_name=NULL, msg_namelen=0, msg_iov=[{iov_base="\311K\1 \0\1\0\0\0\0\0\1\6host-a\7example\7invalid\0\0\34\0\1\0\0)\4\260\0\0\0\0\0\0", iov_len=51}], msg_iovlen=1, msg_controllen=0, msg_flags=0}, msg_len=51}], 2, MSG_NOSIGNAL) = 2
628 recvfrom(6<UDP:[127.0.0.1:58689->127.0.0.53:53]>, ".E\205\243\0\1\0\0\0\0\0\1\6host-a\7example\7invalid\0\0\1\0\1\0\0)\377\326\0\0\0\0\0\0", 2048, 0, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("127.0.0.53")}, [28 => 16]) = 51
628 +++ exited with 0 +++
101 +++ exited with 0 +++`.split('\n');

function seen(lines: readonly string[], own: readonly string[] = [`${UNIT}/state.json`]): TwgTraceSeen {
  const r = makeTwgTraceReader({ inside: [`${UNIT}/slots`], own, cwd: '/srv/start' });
  for (const l of lines) r.line(l);
  return r.end();
}
/** One process that makes these calls and ends. */
const one = (...calls: string[]): TwgTraceSeen => seen([...calls.map((c) => `7 ${c}`), '7 +++ exited with 0 +++']);
const CLEAN: TwgTraceSeen = { state: 'complete', hosts: [], unnamed: 0, outside: 0 };

const escaped = (b: readonly number[]): string => b.map((x) => `\\${x.toString(8).padStart(3, '0')}`).join('');
const label = (host: string): number[] => [...host.split('.').flatMap((l) => [l.length, ...Buffer.from(l)]), 0];
/** A resolver's answer to one question, with one address of four or sixteen bytes. */
const answer = (host: string, address: readonly number[]): number[] =>
  [18, 52, 129, 128, 0, 1, 0, 1, 0, 0, 0, 0, ...label(host), 0, address.length === 4 ? 1 : 28, 0, 1, 192, 12, 0, address.length === 4 ? 1 : 28, 0, 1, 0, 0, 0, 60, 0, address.length, ...address];
const resolves = (host: string, address: readonly number[], fd = 4): string[] => [
  `connect(${String(fd)}<UDP:[1]>, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("192.0.2.53")}, 16) = 0`,
  `recvfrom(${String(fd)}<UDP:[192.0.2.1:5000->192.0.2.53:53]>, "${escaped(answer(host, address))}", 2048, 0, NULL, NULL) = 60`,
];
const v4 = (address: string, port = 443, result = '-1 EINPROGRESS (Operation now in progress)'): string =>
  `connect(9<TCP:[2]>, {sa_family=AF_INET, sin_port=htons(${String(port)}), sin_addr=inet_addr("${address}")}, 16) = ${result}`;

describe('real strace text', () => {
  it('is read whole: calls that came back later, a thread, a pty, UNIX sockets and a killed process, with each act outside the slots counted', () => {
    // Outside: the folder made beside the slots, the file written through the run's own link into it, and the write a wall refused. Unnamed:
    // this machine's own two addresses, both refused; its resolver's is a third and is named by the question.
    expect(seen(REAL)).toEqual({ state: 'complete', hosts: ['host-a.example.invalid'], unnamed: 2, outside: 3 });
  });
  it('a trace that ends before a process does is ended early, whichever process it is, and a call it cut off still counts', () => {
    expect(seen(REAL.slice(0, -1)).state).toBe('ended-early');
    expect(seen(REAL.filter((l) => l !== '633 +++ killed by SIGKILL +++')).state).toBe('ended-early');
    const cut = seen([`7 unlink("/etc/a" <unfinished ...>`, '7 +++ killed by SIGKILL +++']);
    expect(cut).toEqual({ ...CLEAN, outside: 1 });
  });
  it('an empty trace, a line of no known form and a half line are unreadable, and stay so whatever follows', () => {
    expect(seen([]).state).toBe('unreadable');
    for (const bad of ['strace: Process 7 attached', '7 something odd', '7 unlink("/run/unit/slots/a") 0', '7 <... unlink resumed>) = 0']) expect(seen([...REAL, bad]).state, bad).toBe('unreadable');
  });
  it('is written under options that ask for every call it reads, with a string long enough for a resolver\'s answer and no file\'s content', () => {
    const calls = TWG_TRACE_OPTIONS.at(-1)!.replace('trace=', '').split(',').map((c) => c.replace('?', ''));
    for (const l of REAL) { const name = /^\d+ (\w+)\(/.exec(l)?.[1]; if (name !== undefined) expect(calls, name).toContain(name); }
    for (const never of ['read', 'write', 'pread64', 'pwrite64', 'writev', 'all']) expect(calls).not.toContain(never);
    expect(Number(TWG_TRACE_OPTIONS[TWG_TRACE_OPTIONS.indexOf('-s') + 1])).toBeGreaterThanOrEqual(4096);
    expect(TWG_TRACE_OPTIONS).toEqual(expect.arrayContaining(['-f', '-yy']));
  });
});

describe('a file outside the slots', () => {
  it('counts a path that leaves by .., by a link the run made, by a link in the middle, or from a directory not known', () => {
    const opened = (p: string): string => `unlink("${p}") = 0`;
    expect(one(opened(`${SLOT}/a`), opened(`${SLOT}/x/../a`))).toEqual(CLEAN);
    expect(one(opened(`${SLOT}/../../state.txt`)).outside).toBe(1);
    expect(one(`symlink("../..", "${SLOT}/up") = 0`, `chdir("${SLOT}/up") = 0`, opened('a')).outside).toBe(1);
    expect(one(`symlink("/etc", "${SLOT}/e") = 0`, opened(`${SLOT}/e/a`)).outside).toBe(1);
    // the link itself is the run's own, and removing it is no act outside
    expect(one(`symlink("/etc", "${SLOT}/e") = 0`, opened(`${SLOT}/e`)).outside).toBe(0);
    expect(one(`symlink("${SLOT}/b", "${SLOT}/a") = 0`, `symlink("${SLOT}/a", "${SLOT}/b") = 0`, `truncate("${SLOT}/a", 0) = 0`).outside).toBe(1);
    expect(seen(['7 clone(child_stack=NULL, flags=SIGCHLD) = 8', '9 unlink("a") = 0', ...[7, 8, 9].map((p) => `${String(p)} +++ exited with 0 +++`)]).outside).toBe(1);
  });
  it('takes the place an open answered over the name it was asked by, so a link that stood there before is no way out', () => {
    expect(one(`openat(AT_FDCWD<${SLOT}>, "a", O_WRONLY|O_CREAT, 0600) = 3</etc/a>`).outside).toBe(1);
    expect(one(`openat(AT_FDCWD<${SLOT}>, "/etc/a", O_RDONLY) = 3</etc/a>`).outside).toBe(0);
  });
  it('counts a write a wall refused and not one that had nowhere to go', () => {
    for (const wall of ['EROFS (Read-only file system)', 'EACCES (Permission denied)', 'EPERM (Operation not permitted)']) expect(one(`mkdir("/etc/a", 0700) = -1 ${wall}`).outside, wall).toBe(1);
    expect(one('mkdir("/etc/a", 0700) = -1 EEXIST (File exists)').outside).toBe(0);
  });
  it('lets the program and its threads write its own two files, and no process it started', () => {
    const write = `openat(AT_FDCWD<${SLOT}>, "${UNIT}/state.json", O_WRONLY|O_CREAT, 0600) = 3<${UNIT}/state.json>`;
    expect(one(write).outside).toBe(0);
    const from = (flags: string): number => seen([`7 clone(child_stack=NULL, flags=${flags}) = 8`, `8 ${write}`, '8 +++ exited with 0 +++', '7 +++ exited with 0 +++']).outside;
    expect(from('CLONE_VM|CLONE_FS|CLONE_THREAD')).toBe(0);
    expect(from('CLONE_CHILD_CLEARTID|SIGCHLD')).toBe(1);
  });
});

describe('a host', () => {
  it('is named by the answer that gave its address, in either family, and an address no answer gave is counted once', () => {
    const v6 = 'connect(9<TCPv6:[2]>, {sa_family=AF_INET6, sin6_port=htons(443), sin6_flowinfo=htonl(0), inet_pton(AF_INET6, "2001:db8::a", &sin6_addr), sin6_scope_id=0}, 28) = 0';
    expect(one(...resolves('api.atlassian.com', [192, 0, 2, 7]), v4('192.0.2.7'))).toEqual({ ...CLEAN, hosts: ['api.atlassian.com'] });
    expect(one(...resolves('api.atlassian.com', [0x20, 1, 0xd, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10]), v6)).toEqual({ ...CLEAN, hosts: ['api.atlassian.com'] });
    expect(one(v4('192.0.2.8'), v4('192.0.2.8'), v4('192.0.2.9'))).toEqual({ ...CLEAN, unnamed: 2 });
  });
  it('counts a contact that failed, one on another port, one made without connecting, and an address written as a mapped one', () => {
    expect(one(v4('192.0.2.8', 443, '-1 ENETUNREACH (Network is unreachable)')).unnamed).toBe(1);
    expect(one(v4('192.0.2.8', 22)).unnamed).toBe(1);
    expect(one('sendto(9<UDP:[2]>, "x", 1, 0, {sa_family=AF_INET, sin_port=htons(443), sin_addr=inet_addr("192.0.2.8")}, 16) = 1').unnamed).toBe(1);
    const mapped = 'connect(9<TCPv6:[2]>, {sa_family=AF_INET6, sin6_port=htons(443), sin6_flowinfo=htonl(0), inet_pton(AF_INET6, "::ffff:192.0.2.7", &sin6_addr), sin6_scope_id=0}, 28) = 0';
    expect(one(...resolves('api.atlassian.com', [192, 0, 2, 7]), mapped).unnamed).toBe(0);
  });
  it('counts each loopback address, and the unspecified one, tried on a port other than the resolver\'s, whether it was reached or not, and whatever name an answer gave it', () => {
    for (const result of ['0', '-1 EINPROGRESS (Operation now in progress)', '-1 ECONNREFUSED (Connection refused)', '-1 EPERM (Operation not permitted)']) {
      expect(one(v4('127.0.0.1', 4873, result)).unnamed, result).toBe(1);
    }
    for (const address of ['127.0.0.53', '127.9.9.9', '0.0.0.0']) expect(one(v4(address, 4873)).unnamed, address).toBe(1);
    const v6 = (address: string): string => `connect(9<TCPv6:[2]>, {sa_family=AF_INET6, sin6_port=htons(4873), sin6_flowinfo=htonl(0), inet_pton(AF_INET6, "${address}", &sin6_addr), sin6_scope_id=0}, 28) = 0`;
    for (const address of ['::1', '::', '::ffff:127.0.0.1']) expect(one(v6(address)).unnamed, address).toBe(1);
    expect(one(v4('127.0.0.1', 4873), v4('127.0.0.1', 80), v6('::1')).unnamed, 'each address once').toBe(2);
    expect(one(...resolves('api.atlassian.com', [127, 0, 0, 1]), v4('127.0.0.1'))).toEqual({ ...CLEAN, hosts: ['api.atlassian.com'], unnamed: 1 });
    // A resolver may answer the unspecified address for a name it blocks, and a contact with it stays on this machine.
    expect(one(...resolves('api.atlassian.com', [0, 0, 0, 0]), v4('0.0.0.0'))).toEqual({ ...CLEAN, hosts: ['api.atlassian.com'], unnamed: 1 });
    for (const last of [0, 1]) {
      expect(one(...resolves('api.atlassian.com', [...Array<number>(15).fill(0), last]), v6(last === 0 ? '::' : '::1')), String(last)).toEqual({ ...CLEAN, hosts: ['api.atlassian.com'], unnamed: 1 });
    }
    // The resolver's own contact stays what it was: read from its question.
    expect(one(...resolves('api.atlassian.com', [192, 0, 2, 7]).map((l) => l.replaceAll('192.0.2.53', '127.0.0.53')), v4('192.0.2.7'))).toEqual({ ...CLEAN, hosts: ['api.atlassian.com'] });
  });
  it('counts a resolver\'s socket on which no question was read, a stream one among them, and one used again without one', () => {
    const ask = 'connect(4<UDP:[1]>, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("192.0.2.53")}, 16) = 0';
    expect(one(ask).unnamed).toBe(1);
    expect(one(ask, ask).unnamed).toBe(2);
    expect(one(v4('192.0.2.53', 53)).unnamed).toBe(1);
    expect(one(ask.replace('= 0', '= -1 ENETUNREACH (Network is unreachable)')).unnamed).toBe(0);
  });
  it('reads no question out of a stream, or out of bytes that only look like one', () => {
    const bytes = escaped(answer('api.atlassian.com', [192, 0, 2, 7]));
    expect(one(`recvfrom(9<TCP:[192.0.2.1:5000->192.0.2.8:443]>, "${bytes}", 2048, 0, NULL, NULL) = 60`).hosts).toEqual([]);
    expect(twgDnsOf([...Buffer.from('GET / HTTP/1.1\r\nHost: a.example\r\n')])).toBeNull();
    expect(twgDnsOf(answer('api.atlassian.com', [192, 0, 2, 7]))).toEqual({ name: 'api.atlassian.com', addresses: ['192.0.2.7'] });
    expect(twgDnsOf(answer('api.atlassian.com', [192, 0, 2, 7]).slice(0, -2))).toEqual({ name: 'api.atlassian.com', addresses: [] });
  });
});
