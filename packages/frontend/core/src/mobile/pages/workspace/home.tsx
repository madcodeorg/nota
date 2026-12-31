import { AppTabs } from '../../components/app-tabs';
import { HomeHeader } from '../../views/home-header';
import { HomeHub } from '../../views/home-hub';
import { RecentDocs } from '../../views/recent-docs';

export const Component = () => {
  return (
    <>
      <HomeHeader />
      <RecentDocs />
      <HomeHub />
      <AppTabs />
    </>
  );
};
