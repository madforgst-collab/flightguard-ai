// Intelligent Packing Reminder — rule-based generator that mimics an LLM.
// In production the same structured output is produced by GPT from the
// destination + trip type; here we use transparent rules so the demo is
// deterministic and offline.

import type { PackingItem, TripInput } from '@/types';

function item(id: string, label: string, category: PackingItem['category'], essential: boolean): PackingItem {
  return { id, label, category, essential, checked: false };
}

export function generatePacking(input: TripInput, destinationHint = ''): PackingItem[] {
  const intl = /(intl|IN|japan|china|uk|france|germany|korea|uae|canada|aus)/i.test(
    input.identifier + ' ' + destinationHint
  );
  const list: PackingItem[] = [
    item('passport', 'Passport', 'document', true),
    item('wallet', 'Wallet & ID', 'document', true),
    item('phone', 'Phone + charger', 'tech', true),
    item('powerbank', 'Power bank', 'tech', true),
    input.kind === 'flight'
      ? item('boarding_pass', 'Boarding pass', 'document', true)
      : item('train_ticket', 'Train ticket', 'document', true),
    item('keys', 'House keys', 'other', true),
    item('medicine', 'Personal medicine', 'health', true),
    item('mask', 'Face mask', 'health', false),
  ];

  if (intl) {
    list.push(
      item('visa', 'Visa / eTA', 'document', true),
      item('adapter', 'Travel power adapter', 'tech', true),
      item('cash', 'Local currency', 'other', false),
      item('vaccine', 'Vaccine / health cert', 'health', false)
    );
  }
  if (input.kind === 'flight') {
    list.push(
      item('laptop', 'Laptop', 'tech', false),
      item('headphones', 'Headphones', 'tech', false),
      item('pillow', 'Neck pillow', 'comfort', false),
      item('water', 'Empty water bottle', 'comfort', false)
    );
  } else {
    list.push(
      item('book', 'Book / ebook', 'comfort', false),
      item('snack', 'Snack & water', 'comfort', false)
    );
  }
  return list;
}
