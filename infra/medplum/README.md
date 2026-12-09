# infra/medplum: ambiente local + ferramentas da Fase 1

Medplum local para **uso real** do tutor, mais os comandos que entregam o resumo para a consulta antes do app existir. Segue o [ADR 0003](../../docs/adr/0003-modelo-tutor-com-varios-pets.md): um `RelatedPerson` por pet, ligados por `Person`.

## Primeira vez

```bash
cd infra/medplum
docker compose up -d          # Medplum em 127.0.0.1:8103 (API) e :3000 (painel)
npm ci
npm run setup                 # projeto, políticas de acesso, catálogo e tutor (idempotente)
```

O spike usa as mesmas portas. Rode um ambiente de cada vez (`docker compose down` no outro).

## Do dia a dia

```bash
# 1. Importar a planilha: exporte como CSV (Arquivo → Fazer download → .csv)
npm run importar -- ~/Downloads/pets.csv              # PRÉVIA: não grava nada
npm run importar -- ~/Downloads/pets.csv --detalhes   # + prévia completa em .local/importacao-previa.json
npm run importar -- ~/Downloads/pets.csv --aplicar    # grava (pode repetir: não duplica)
#    opção: --especie cao   (padrão: gato)

# 2. Registrar pesagens (histórico de peso)
npm run peso -- "Nome do pet" 4,3
npm run peso -- "Nome do pet" 4,1 --data 2026-10-20

# 3. Gerar o resumo em PDF para a consulta
npm run resumo                    # todos os pets
npm run resumo -- --pet "Nome"    # um pet
#    → .local/resumos/dev-resumo-<pet>-<data>.pdf
```

## Perfis
- **`dev`** (padrão): os **dados reais** dos seus pets.
- **`teste`**: outro projeto no mesmo servidor, para dados **sintéticos**. Use `PERFIL=teste npm run ...` (ex.: `PERFIL=teste npm run importar -- ../../fixtures/planilha-exemplo.csv --aplicar`).

## Onde ficam os dados
- **Registros:** no Postgres do Docker (volume `petproject_medplum-postgres-data`). `docker compose down` mantém os dados. **`docker compose down -v` APAGA tudo.**
- **`.local/`** (não versionado, permissão 600): credenciais geradas (admin e tutor por perfil), prévias de importação e PDFs.
- Ainda **não há backup**. Antes de depender só disso, faça um dump: `docker compose exec postgres pg_dump -U medplum medplum > backup.sql` (guarde fora do repositório).

## Garantias (verificadas)
- O tutor grava os registros clínicos com a própria conta. As políticas exigem a tag `owner-reported`, bloqueiam `primarySource=true` e não permitem apagar.
- Importação e pesagem são **idempotentes**. A importação é **dry-run por padrão**.
- A saída dos comandos mostra só números de linha, IDs e contagens, nunca valores das células.
- `npm test`: testes do mapeamento da planilha com `fixtures/planilha-exemplo.csv`.
