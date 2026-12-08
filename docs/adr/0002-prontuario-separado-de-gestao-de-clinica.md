# ADR 0002: Prontuário separado da gestão de clínica (PMS)

- **Status:** Aceito (2026-11-18)
- **Data:** 2026-11-18

## Contexto
Pedidos e resultados de exames são necessários. Ao pensar neles aparecem agendamento, vendas, estoque e financeiro, que são operação de clínica. Os sistemas de mercado juntam tudo, e por isso o prontuário fica preso a uma clínica.

## Decisão
- O **núcleo** guarda só o que pertence ao pet: histórico clínico, incluindo pedidos e resultados de exames (`ServiceRequest`, `DiagnosticReport`, `Observation`), receitas e procedimentos.
- **Gestão de clínica** (agenda, vendas, estoque, financeiro, fiscal) fica em um sistema separado, nosso no futuro ou de terceiros. Ela se integra ao núcleo só via FHIR API e Subscriptions.
- O núcleo não depende do PMS. O PMS depende do núcleo (lê o pet e escreve atos clínicos com consentimento).
- Detalhes e zonas cinzentas em [`../limites-do-sistema.md`](../limites-do-sistema.md).

## Visão: suíte modular
A intenção é cobrir **tudo** com o tempo (prontuário, agenda, vendas/PDV, estoque, financeiro…), mas como **apps independentes**:
- Cada app resolve um contexto, é implantável separadamente e conversa com os outros **só pela API pública** (FHIR + eventos).
- Uma clínica pode usar a suíte inteira, só o prontuário, ou o prontuário com o PMS de terceiros que já usa. Quem não quiser trocar tudo **complementa** com os nossos apps que fizerem sentido.
- Nenhum app nosso recebe acesso privilegiado (atalho no banco, API interna). Se um app nosso precisa de algo, a API pública ganha esse algo. É isso que garante que terceiros consigam integrar no mesmo nível.
- Monorepo ou um repositório por app: a decidir quando o segundo app começar.

## Consequências
- Um vet autônomo usa o núcleo sem precisar de PMS.
- Algumas telas (ex.: "fechar consulta e cobrar") vão orquestrar dois sistemas, o que tem custo de UX e de integração.
- O PMS próprio, se existir, vai consumir a mesma API pública que um PMS de terceiros. Isso nos obriga a manter a API boa.
