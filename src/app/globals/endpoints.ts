/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { environment } from '@env';

const baseUrl = `${environment.baseUrl}${environment.graviteeEndpoints ? '/fineract-protected-movil' : '' }`;
const baseUrlapis = `${environment.baseUrlapis}/fineract-protected`;

export const TENANT_HEADERS = {
  'Fineract-Platform-TenantId': environment.TENANT_ID,
  'Content-Type': 'application/json'
};

export const ENDPOINTS = {
  authentication: `${baseUrl}${environment.LOGIN_ENDPOINT}`,
  logout: `${baseUrl}/self/authentication/logout`,
  refresh: `${baseUrl}/self/authentication/token`,
  clients: `${baseUrl}/self/clients`,
  clientsProtected: `${baseUrlapis}/clients`,
  clientImages: `${baseUrl}/self/clients/{clientId}/images`,
  /** KYC files (selfie, ID images, liveness video, evidence) stored as Fineract client documents (plugin ≥ KYC patch). */
  clientDocuments: `${baseUrl}/self/clients/{clientId}/documents`,
  /** Onboarding progress of the authenticated user (DOCUMENT_UPLOAD, LIVENESS_CHECK, IDENTITY_VERIFICATION…). */
  onboardingSteps: `${baseUrl}/self/onboarding/steps`,
  beneficiariesTpt: `${baseUrl}/self/beneficiaries/tpt`,
  beneficiaryext: `${baseUrl}/beneficiaries/ext`,
  accounts: `${baseUrl}/self/clients/{clientId}/accounts`,
  changeData: `${baseUrl}/user`,
  selfUser: `${baseUrl}/self/user`,
  savingsAccountsTransactions: `${baseUrl}/self/savingsaccounts/{savingAccount}?associations=transactions`,
  accountTransfers: `${baseUrl}/self/accounttransfers`,
  accountTransfersTemplate: `${baseUrl}/self/accounttransfers/template`,
  registration: `${baseUrl}/registration`,
  /**
   * Self-enrollment (selfservice-plugin): creates the client and a disabled user, and e-mails a 6-digit
   * code; `…/confirm` activates the user with it. Public routes (no Authorization).
   */
  selfEnrollment: `${baseUrl}/self/registration/client-user`,
  selfEnrollmentConfirm: `${baseUrl}/self/registration/client-user/confirm`,
  /** Company types of the institution (Constitution code); public, for the company enrollment. */
  companyTypes: `${baseUrl}/self/registration/company-types`,
  /** «Ya soy cliente»: lookup by CURP/RFC + client number, date check, code, user creation (plugin existing-client API). */
  existingClient: `${baseUrl}/self/registration/existing-client`,
  /** SelfOfficesApiResource: list, /{id}/geolocation, /{id}/address (no nearest search). */
  selfOffices: `${baseUrl}/self/offices`,
  codesOptions: `${baseUrl}/codes`,
  /** SelfFaqApiResource: questions of Ayuda per channel (m_template of the tenant) and anonymous usage events. */
  selfFaq: `${baseUrl}/self/faq`,
  selfFaqEvents: `${baseUrl}/self/faq/events`,
  /** SelfActivityApiResource: sign-ins and sensitive actions of the authenticated user (limit, offset, type). */
  selfActivity: `${baseUrl}/self/activity`,
  /** SelfSupportApiResource: areas that receive messages, and messages with a folio. */
  selfSupportTopics: `${baseUrl}/self/support/topics`,
  selfSupportRequests: `${baseUrl}/self/support/requests`,
  /** SelfChatApiResource: state, /conversations and /conversations/{folio}. The messages go to Chatwoot. */
  selfTransactionProfile: `${baseUrl}/self/transaction-profile`,
  selfTransactionProfileActivities: `${baseUrl}/self/transaction-profile/activities`,
  selfTransactionProfileHistory: `${baseUrl}/self/transaction-profile/history`,
  selfChat: `${baseUrl}/self/chat`,
  cep: `${environment.baseUrl}/banbi/spei-karpay/spei/karpay/mifos`,
  savingsAccounts: `${baseUrl}/self/savingsaccounts`,
  loans: `${baseUrl}/self/loans`,
  loanDetail: `${baseUrl}/self/loans/{loanId}?associations=repaymentSchedule,transactions`,
  ['password']: `${baseUrl}/self/password`,
  codesOptionsapis: `${baseUrlapis}/codes`,
  stepupConfig: `${baseUrl}/self/stepup/config`,
  stepupChallenges: `${baseUrl}/self/stepup/challenges`,
  stepupVerify: (challengeId: string) => `${baseUrl}/self/stepup/challenges/${challengeId}/verify`,
  stepupResend: (challengeId: string) => `${baseUrl}/self/stepup/challenges/${challengeId}/resend`,
  // Clave dinámica: app autenticadora del plugin.
  dynamicKey: `${baseUrl}/self/stepup/totp`,
  dynamicKeyEnrollment: `${baseUrl}/self/stepup/totp/enrollment`,
  dynamicKeyConfirm: `${baseUrl}/self/stepup/totp/enrollment/confirm`,
  dynamicKeyRecoveryCodes: `${baseUrl}/self/stepup/totp/recovery-codes`,
  // NIP de transacciones (selfservice-plugin). No hay endpoint de «validar NIP»: se valida en un challenge.
  transactionPinStatus: `${baseUrl}/self/transaction-pin/status`,
  transactionPinEnroll: `${baseUrl}/self/transaction-pin/enroll`,
  transactionPinChange: `${baseUrl}/self/transaction-pin/change`,
  transactionPinResetConfirm: `${baseUrl}/self/transaction-pin/reset/confirm`,
  // Autorización de operaciones con el NIP (marco propio, separado de step-up).
  transactionAuthorizationChallenges: `${baseUrl}/self/transaction-authorizations/challenges`,
  transactionAuthorizationVerify: (challengeId: string) => `${baseUrl}/self/transaction-authorizations/challenges/${encodeURIComponent(challengeId)}/verify`,
  transactionAuthorizationAdditionalFactor: (challengeId: string) =>
    `${baseUrl}/self/transaction-authorizations/challenges/${encodeURIComponent(challengeId)}/additional-factor`
}
