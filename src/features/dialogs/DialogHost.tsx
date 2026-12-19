import { useUi } from '../../app/store';
import { CheckinDrawer } from './CheckinDrawer';
import { ClientFormModal } from './ClientFormModal';
import { PaymentModal } from './PaymentModal';
import { PlanModal } from './PlanModal';
import { SubModal } from './SubModal';

export function DialogHost() {
  const d = useUi((s) => s.dialog);
  if (!d) return null;
  switch (d.type) {
    case 'client':
      return <ClientFormModal key={`c${d.id ?? 'new'}`} id={d.id} />;
    case 'checkin':
      return <CheckinDrawer key={`k${d.clientId}`} clientId={d.clientId} kind={d.kind} />;
    case 'payment':
      return <PaymentModal key={`p${d.clientId}`} clientId={d.clientId} subscriptionId={d.subscriptionId} />;
    case 'sub':
      return <SubModal key={`s${d.mode}${d.subId}`} mode={d.mode} clientId={d.clientId} subId={d.subId} />;
    case 'plan':
      return <PlanModal key={`pl${d.id ?? 'new'}`} id={d.id} />;
  }
}
