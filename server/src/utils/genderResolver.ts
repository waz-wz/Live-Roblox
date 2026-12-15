import { randomUUID } from 'node:crypto';
import type { ApplicantGender } from '../types/game.js';

const FEMALE_TOKENS = new Set([
  'siti', 'ayu', 'putri', 'puteri', 'putry', 'rina', 'rini', 'dewi', 'sari',
  'dina', 'dini', 'nisa', 'annisa', 'anisa', 'cantik', 'hijab', 'mbak', 'mba',
  'sist', 'sista', 'sis', 'bunga', 'lestari', 'amel', 'amelia', 'nadia', 'nadya',
  'tiara', 'fira', 'safira', 'zahra', 'azzahra', 'fitri', 'fitria', 'nurul',
  'indah', 'intan', 'maya', 'ratna', 'wulan', 'citra', 'bella', 'salsa',
  'salsabila', 'aurel', 'alya', 'alia', 'aisyah', 'aisya', 'syifa', 'nabila',
  'nabilla', 'karin', 'karina', 'rani', 'ika', 'eka', 'lia', 'nia', 'mia',
  'tia', 'via', 'vita', 'vera', 'riska', 'risma', 'novi', 'novita', 'mega',
  'melati', 'mutiara', 'cinta', 'laras', 'kirana', 'kartika', 'anggi', 'anggita',
  'gita', 'desi', 'desy', 'yuni', 'yuli', 'yulia', 'dian', 'diana', 'linda',
  'leni', 'lina', 'lisa', 'ani', 'ana', 'anna', 'eva', 'evi', 'hani', 'hana',
  'hanna', 'salma', 'rahma', 'alma', 'tasya', 'natasya', 'jessica', 'chika',
  'caca', 'cewe', 'cewek', 'gadis', 'nyonya', 'bu', 'ibu', 'tante', 'teteh',
  'teh', 'neng', 'uni', 'ukhti', 'shinta', 'sinta', 'widya', 'ratih', 'puspa',
  'amanda', 'clarissa', 'felicia', 'grace', 'michelle', 'stephanie', 'vanessa',
  'veronica', 'angel', 'put', 'ningsih', 'wati', 'kusuma',
]);

const MALE_TOKENS = new Set([
  'budi', 'agus', 'rizky', 'rizki', 'riski', 'andi', 'andy', 'dimas', 'fajar',
  'rehan', 'raihan', 'rayhan', 'mas', 'bang', 'abang', 'bro', 'ojol', 'koko',
  'ko', 'bapak', 'pak', 'om', 'aa', 'akang', 'kang', 'cowok', 'cowo', 'ganteng',
  'putra', 'putera', 'bagus', 'bagas', 'bayu', 'bima', 'adit', 'aditya',
  'radit', 'raditya', 'arif', 'arief', 'ari', 'arie', 'reza', 'rendi', 'rendy',
  'rian', 'ryan', 'riyan', 'aldi', 'aldy', 'aldo', 'angga', 'wahyu', 'taufik',
  'taufiq', 'hidayat', 'ilham', 'irfan', 'ivan', 'iwan', 'indra', 'eko', 'joko',
  'tono', 'toni', 'tony', 'doni', 'donny', 'dedi', 'dedy', 'deni', 'denny',
  'dani', 'danny', 'danu', 'farhan', 'fachri', 'fahri', 'fikri', 'gilang',
  'galih', 'galang', 'hafiz', 'hafidz', 'hendra', 'hendri', 'heri', 'heru',
  'iqbal', 'kevin', 'luthfi', 'lutfi', 'muhammad', 'mohammad', 'mochamad',
  'ahmad', 'achmad', 'abdul', 'naufal', 'pratama', 'prasetyo', 'saputra',
  'satria', 'tegar', 'wahid', 'yoga', 'yogi', 'yusuf', 'zaki', 'zacky',
  'anton', 'asep', 'udin', 'ujang', 'slamet', 'bambang', 'hendro', 'surya',
  'gunawan', 'setiawan', 'kurniawan',
]);

// Unambiguous root substrings for joined usernames without separators (e.g. "putricantik99", "bangagus88")
const FEMALE_SUBSTRINGS = [
  'salsabila', 'annisa', 'cantik', 'lestari', 'amelia', 'safira', 'azzahra',
  'nabila', 'kartika', 'natasya', 'ningsih', 'hijab', 'putri', 'ukhti',
  'cewek', 'teteh', 'siti', 'dewi', 'rina', 'nadia', 'tiara', 'zahra', 'citra',
  'wulan', 'bunga', 'mbak', 'sist',
];

const MALE_SUBSTRINGS = [
  'muhammad', 'mohammad', 'kurniawan', 'setiawan', 'gunawan', 'prasetyo',
  'ganteng', 'saputra', 'pratama', 'aditya', 'raditya', 'raihan', 'rayhan',
  'cowok', 'abang', 'rizky', 'rizki', 'dimas', 'fajar', 'rehan', 'ahmad',
  'bagus', 'bagas', 'farhan', 'gilang', 'hendra', 'naufal', 'satria', 'budi',
  'agus', 'ojol', 'koko', 'putra',
];

let lastResolvedGender: ApplicantGender | null = null;
let sameGenderStreak = 0;
let neutralBalance = 0; // +1 for male, -1 for female (keeps neutral picks 50:50)

function recordGenderPick(picked: ApplicantGender, isNeutralFallback: boolean): ApplicantGender {
  if (lastResolvedGender === picked) {
    sameGenderStreak += 1;
  } else {
    lastResolvedGender = picked;
    sameGenderStreak = 1;
  }

  if (isNeutralFallback) {
    neutralBalance += picked === 'male' ? 1 : -1;
  }
  return picked;
}

function pickBalancedNeutralGender(): ApplicantGender {
  // Anti-streak: never emit 3 identical genders in a row when neutral
  if (lastResolvedGender && sameGenderStreak >= 2) {
    return recordGenderPick(lastResolvedGender === 'male' ? 'female' : 'male', true);
  }
  // Keep long-run neutral picks balanced 50:50
  if (neutralBalance >= 2) {
    return recordGenderPick('female', true);
  }
  if (neutralBalance <= -2) {
    return recordGenderPick('male', true);
  }
  const picked: ApplicantGender = Math.random() < 0.5 ? 'female' : 'male';
  return recordGenderPick(picked, true);
}

/**
 * Resolves `'male' | 'female'` from Indonesian username/name heuristics,
 * falling back to a balanced 50:50 random pick with anti-streak protection.
 */
export function resolveApplicantGender(username: string, comment?: string): ApplicantGender {
  const cleanUser = username.toLowerCase().replace(/^@+/, '');
  const tokens = cleanUser.split(/[^a-z]+/).filter(Boolean);

  let femaleHits = 0;
  let maleHits = 0;

  for (const tok of tokens) {
    if (FEMALE_TOKENS.has(tok)) femaleHits += 2;
    if (MALE_TOKENS.has(tok)) maleHits += 2;
  }

  // Fallback substring scan for joined usernames without underscores/dots
  if (femaleHits === 0 && maleHits === 0) {
    const lettersOnly = tokens.join('');
    for (const sub of FEMALE_SUBSTRINGS) {
      if (lettersOnly.includes(sub)) {
        femaleHits += 1;
        break;
      }
    }
    for (const sub of MALE_SUBSTRINGS) {
      if (lettersOnly.includes(sub)) {
        maleHits += 1;
        break;
      }
    }
  }

  // Secondary hint from explicit self-reference in comment when username is neutral
  if (femaleHits === 0 && maleHits === 0 && comment) {
    const lowerComment = comment.toLowerCase();
    if (/\b(saya cewek|aku cewek|saya cewe|aku cewe|mahasiswi|karyawati|hijaber|bumil)\b/.test(lowerComment)) {
      femaleHits += 1;
    } else if (/\b(saya cowok|aku cowok|saya cowo|aku cowo|bapak anak|suami|abang ojol)\b/.test(lowerComment)) {
      maleHits += 1;
    }
  }

  if (femaleHits > maleHits) {
    return recordGenderPick('female', false);
  }
  if (maleHits > femaleHits) {
    return recordGenderPick('male', false);
  }
  return pickBalancedNeutralGender();
}

/**
 * Generates a unique per-comment/per-turn appearance seed (independent of username hash)
 * so repeated comments from the same username always spawn a fresh visual character.
 */
export function createAppearanceSeed(seedPrefix?: string): string {
  const prefix = (seedPrefix ?? randomUUID()).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
  const ts = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0xffffffff)
    .toString(36)
    .padStart(6, '0');
  return `${prefix}-${ts}-${rand}`;
}
