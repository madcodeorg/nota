import { BooksIcon, HouseIcon, SparkleIcon } from '@phosphor-icons/react';

import { AppTabCreate } from './create';
import { AppTabJournal } from './journal';
import type { Tab } from './type';

export const tabs: Tab[] = [
  {
    key: 'home',
    to: '/home',
    label: 'Home',
    Icon: HouseIcon,
  },
  {
    key: 'all',
    to: '/all',
    label: 'Library',
    Icon: BooksIcon,
  },
  {
    key: 'new',
    custom: AppTabCreate,
  },
  {
    key: 'journal',
    custom: AppTabJournal,
  },
  {
    key: 'ai',
    to: '/ai',
    label: 'Nota AI',
    Icon: SparkleIcon,
  },
];
