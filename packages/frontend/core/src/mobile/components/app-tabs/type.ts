interface AppTabBase {
  key: string;
}
export interface AppTabLink extends AppTabBase {
  Icon: React.FC;
  to: string;
  label: string;
}

export interface AppTabCustom extends AppTabBase {
  custom: (props: AppTabCustomFCProps) => React.ReactNode;
}

export type Tab = AppTabLink | AppTabCustom;

export interface AppTabCustomFCProps {
  tab: Tab;
}
