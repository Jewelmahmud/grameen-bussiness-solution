export const JOB_STATUS_OPTIONS = [
  { value: 'received', label: 'গৃহীত (Received)', color: 'info' },
  { value: 'diagnosed', label: 'নির্ণীত (Diagnosed)', color: 'secondary' },
  { value: 'waiting_parts', label: 'পার্টস অপেক্ষায়', color: 'warning' },
  { value: 'in_repair', label: 'মেরামত চলছে', color: 'primary' },
  { value: 'ready', label: 'ডেলিভারির জন্য প্রস্তুত', color: 'success' },
  { value: 'delivered', label: 'ডেলিভারি সম্পন্ন', color: 'default' },
  { value: 'cancelled', label: 'বাতিল', color: 'error' },
];

export const JOB_MOVES = {
  received: ['diagnosed', 'waiting_parts', 'in_repair', 'ready', 'cancelled'],
  diagnosed: ['waiting_parts', 'in_repair', 'ready', 'cancelled'],
  waiting_parts: ['in_repair', 'ready', 'cancelled'],
  in_repair: ['waiting_parts', 'ready', 'cancelled'],
  ready: ['in_repair', 'delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};

export const jobStatusInfo = (status) =>
  JOB_STATUS_OPTIONS.find((s) => s.value === status) || { value: status, label: status, color: 'default' };
