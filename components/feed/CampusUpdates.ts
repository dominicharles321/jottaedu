export type UpdateCategory = 'Exam' | 'Deadline' | 'Campus' | 'Library';

export interface CampusUpdate {
  id: string;
  schoolShort: string;
  source: string;
  category: UpdateCategory;
  title: string;
  summary: string;
  time: string;
  likes: number;
  pinned?: boolean;
}

export const SAMPLE_CAMPUS_UPDATES: CampusUpdate[] = [
  {
    id: 'upd-unilag-1',
    schoolShort: 'UNILAG',
    source: 'Academic Notice',
    category: 'Deadline',
    title: 'Course registration edit window closes Friday at 11:59 PM',
    summary: 'Double-check your unit load on the student portal before late registration charges apply. Keep GST electives confirmed.',
    time: '1h',
    likes: 42,
    pinned: true,
  },
  {
    id: 'upd-unilag-2',
    schoolShort: 'UNILAG',
    source: 'Library Desk',
    category: 'Library',
    title: 'Main Library extends evening reading hours to 10:00 PM',
    summary: '2nd floor quiet wing stays open till 10 PM through test week. Bring your valid ID card at the front desk.',
    time: '4h',
    likes: 28,
  },
  {
    id: 'upd-unilag-3',
    schoolShort: 'UNILAG',
    source: 'Faculty Alert',
    category: 'Exam',
    title: 'GST 101 CBT mock practice timetable released',
    summary: '100L and Direct Entry students should check their assigned batch slot so you do not miss your attendance mark.',
    time: '6h',
    likes: 61,
  },
  {
    id: 'upd-unn-1',
    schoolShort: 'UNN',
    source: 'Academic Notice',
    category: 'Deadline',
    title: 'First semester bio-data clearance reminder for freshers',
    summary: 'Verify uploaded O-level scratch cards and passport details with your faculty officer before Friday.',
    time: '2h',
    likes: 34,
    pinned: true,
  },
  {
    id: 'upd-unn-2',
    schoolShort: 'UNN',
    source: 'Exam Desk',
    category: 'Exam',
    title: 'Draft continuous assessment calendar posted for Sciences',
    summary: 'Most 100L and 200L departmental quizzes start next week Monday. Check your course rep group for hall changes.',
    time: '5h',
    likes: 53,
  },
  {
    id: 'upd-oau-1',
    schoolShort: 'OAU',
    source: 'Campus Bulletin',
    category: 'Campus',
    title: 'Hezekiah Oluwasanmi Library seats filling early during test week',
    summary: 'Morning study sessions open promptly at 8:00 AM. Quiet wing desks on level 2 fill up by 9:30 AM.',
    time: '1h',
    likes: 39,
    pinned: true,
  },
  {
    id: 'upd-oau-2',
    schoolShort: 'OAU',
    source: 'Academic Notice',
    category: 'Deadline',
    title: 'Late add/drop form verification ends this Thursday',
    summary: 'Ensure both your HOD and course adviser have signed off on any dropped electives to protect your CGPA.',
    time: '7h',
    likes: 27,
  },
  {
    id: 'upd-ui-1',
    schoolShort: 'UI',
    source: 'Library Desk',
    category: 'Library',
    title: 'Kenneth Dike Library overnight reading room opens next week',
    summary: 'Access requires your current session ID card. Laptops and power banks allowed in designated sockets.',
    time: '2h',
    likes: 47,
    pinned: true,
  },
  {
    id: 'upd-ui-2',
    schoolShort: 'UI',
    source: 'Academic Notice',
    category: 'Exam',
    title: 'GES 101 mid-semester quiz syllabus trimmed to Chapters 1–4',
    summary: 'Focus your 60-second gists and practice questions on comprehension rules and sentence agreement.',
    time: '5h',
    likes: 65,
  },
  {
    id: 'upd-lasu-1',
    schoolShort: 'LASU',
    source: 'Campus Bulletin',
    category: 'Deadline',
    title: 'Portal course form print-out submission deadline approaching',
    summary: 'Print two signed copies of your finalized course form for your department secretary before tests start.',
    time: '3h',
    likes: 31,
    pinned: true,
  },
  {
    id: 'upd-uniben-1',
    schoolShort: 'UNIBEN',
    source: 'Faculty Alert',
    category: 'Exam',
    title: '100L General Studies CBT batch list updated',
    summary: 'Check your matric number batch early and arrive 20 minutes before your test window.',
    time: '2h',
    likes: 44,
    pinned: true,
  },
];

export function getUpdatesForSchool(schoolShort: string): CampusUpdate[] {
  const normalized = schoolShort.trim().toUpperCase();
  const specific = SAMPLE_CAMPUS_UPDATES.filter(
    (item) => item.schoolShort.toUpperCase() === normalized
  );
  if (specific.length > 0) return specific;
  return [
    {
      id: `upd-generic-${normalized}-1`,
      schoolShort: normalized,
      source: 'Campus Bulletin',
      category: 'Campus',
      title: `${normalized} course registration & test prep reminder`,
      summary: 'Confirm your registered course units early and share verified faculty notices in The Yard for classmates.',
      time: '2h',
      likes: 18,
      pinned: true,
    },
    {
      id: `upd-generic-${normalized}-2`,
      schoolShort: normalized,
      source: 'Study Tip',
      category: 'Exam',
      title: 'Test week checklist: lock down your 100L–400L GST units',
      summary: 'Run one 30-second Fact or Cap quiz daily and save high-unit courses in the CGPA planner.',
      time: '6h',
      likes: 24,
    },
  ];
}
