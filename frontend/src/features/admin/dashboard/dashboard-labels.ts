import type { DashboardAction } from '@/features/admin/dashboard/admin-dashboard-api';

const ENTITY_LABEL: Record<string, string> = {
  administrator: 'o administrador',
  beneficiary_entity: 'a entidade',
  cancellation_reason: 'o motivo de cancelamento',
  category: 'a categoria',
  establishment: 'o estabelecimento',
  food: 'o alimento',
  food_catalog_item: 'o item do catálogo',
  job: 'a tarefa agendada',
  measurement_unit: 'a unidade de medida',
  order: 'o pedido',
  prohibited_term: 'o termo proibido',
  suggestion: 'a sugestão',
};

const VERB_LABEL: Record<string, string> = {
  approve: 'aprovou',
  create: 'cadastrou',
  delete: 'excluiu',
  reject: 'rejeitou',
  restore: 'restaurou',
  run: 'executou',
  soft_delete: 'excluiu logicamente',
  update: 'editou',
};

const JOB_LABEL: Record<string, string> = {
  'daily-jobs': 'de tarefas diárias',
  'entity-reminders': 'de lembretes das entidades',
  'establishment-reminders': 'de lembretes dos estabelecimentos',
  'order-expiration': 'de expiração de pedidos',
  'unverified-accounts-cleanup': 'de limpeza de contas não confirmadas',
};

export function actionDescription(action: DashboardAction): string {
  const separator = action.action.lastIndexOf('.');
  const prefix = action.action.slice(0, separator);
  const verb = action.action.slice(separator + 1);
  const entity = ENTITY_LABEL[prefix] ?? prefix;
  const target =
    prefix === 'job'
      ? `${entity} ${JOB_LABEL[action.entityId] ?? action.entityId}`
      : `${entity} #${action.entityId}`;
  return `${VERB_LABEL[verb] ?? verb} ${target}`;
}
