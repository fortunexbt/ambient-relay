// What Relay knows a first step for. Notes are fixed text and never quote the person,
// so nothing somebody types can be reflected back into a channel.
const TOPICS = [
  {
    id: 'network',
    label: 'Networks and Wi-Fi',
    pattern: /\b(?:wi-?fi|wireless|wlan\w*|wpa\w*|wep|ethernet|eth\d|dhcp|dns|router|ndiswrapper|broadcom|network\w*|internet|vpn\w*|firewall|iptables|proxy|modem|ping)\b/i,
    note: 'Nobody has picked this up yet, so here is a first step. Run `ip addr` and `ping -c 3 1.1.1.1` and post what they print. That separates a missing driver from a missing address from a DNS problem.',
  },
  {
    id: 'display',
    label: 'Graphics and displays',
    pattern: /\b(?:nvidia|ati|radeon|intel graphics|fglrx|graphics?|video card|xorg\w*|x11|resolution|monitor|display|screen|compiz|beryl|opengl|3d|dual ?head|xrandr|gpu)\b/i,
    note: 'Nobody has picked this up yet, so here is a first step. Run `lspci -k | grep -A3 -i vga` and post the output with the resolution you expected. The driver line decides what to try next.',
  },
  {
    id: 'sound',
    label: 'Sound',
    pattern: /\b(?:sound\w*|audio|alsa\w*|pulse(?:audio)?|speakers?|headphones?|microphone|mic|volume|mp3|midi|mixer)\b/i,
    note: 'Nobody has picked this up yet, so here is a first step. Run `aplay -l`, then check for muted channels in `alsamixer`, where MM means muted. Post the card name if both look right.',
  },
  {
    id: 'packages',
    label: 'Packages and updates',
    pattern: /\b(?:apt\w*|apt-get|dpkg|synaptic|aptitude|package\w*|repos?|repositor\w+|sources\.list|\.?debs?|ppa|snap|upgrade\w*|update\w*|install(?:ed|ing|er|s)?|uninstall\w*|dependenc\w+|compile|compiling|make)\b/i,
    note: 'Nobody has picked this up yet, so here is a first step. Post the exact command and the first error line, not the last. `apt-cache policy PACKAGE` shows which version you would get and from where.',
  },
  {
    id: 'disks',
    label: 'Disks and booting',
    pattern: /\b(?:grub\w*|boot\w*|partition\w*|disks?|drives?|hdd|ssd|usb|ntfs|fat32|ext[234]|fstab|mount\w*|raid|lvm|gparted|live ?cd|cd-?rom|dvd|iso|burn\w*|swap|bios|kernel)\b/i,
    note: 'Nobody has picked this up yet, so here is a first step. Run `lsblk -f` and post it before changing anything. If the disk holds data you need, copy that off first.',
  },
  {
    id: 'servers',
    label: 'Servers and shells',
    pattern: /\b(?:ssh\w*|sshd|samba|smb|nfs|apache\w*|nginx|mysql|php\w*|ftp|server\w*|cron\w*|bash|shell|script\w*|sudo|root|permissions?|chmod|chown|terminal|daemon|init\.d|systemd|command line)\b/i,
    note: 'Nobody has picked this up yet, so here is a first step. Check whether the service is running and what it logged, with `systemctl status NAME` and `journalctl -u NAME -n 30`. Post the lines around the first error.',
  },
].map((topic) => Object.freeze(topic));

export const ANYTHING_ELSE = Object.freeze({
  id: 'other',
  label: 'Anything else',
  note: 'Nobody has picked this up yet. Say what you ran, what you expected and what happened instead, and which release you are on. That gives the next person something to answer.',
});

export const TOPIC_IDS = Object.freeze([...TOPICS.map((topic) => topic.id), ANYTHING_ELSE.id]);

export function topicOf(text) {
  let best = ANYTHING_ELSE;
  let most = 0;
  for (const topic of TOPICS) {
    const hits = new Set(text.toLowerCase().match(new RegExp(topic.pattern.source, 'gi')) ?? []).size;
    if (hits > most) {
      most = hits;
      best = topic;
    }
  }
  return best;
}

export function topicById(id) {
  return TOPICS.find((topic) => topic.id === id) ?? ANYTHING_ELSE;
}
