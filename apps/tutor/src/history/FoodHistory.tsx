import { petName } from '../fhir';
import { FoodList, FoodPreferences } from '../FoodSummary';
import { t } from '../i18n';
import type { PetData } from '../petData';

export function FoodHistory({ data }: { data: PetData }) {
  return (
    <div className="flow">
      <h1>{t.food.title}</h1>
      <p className="flow-subtitle">{petName(data.pet)}</p>
      <section className="card">
        {data.foodIntakes.length ? (
          <>
            <FoodPreferences intakes={data.foodIntakes} top={10} />
            <h3>{t.food.all}</h3>
            <FoodList intakes={data.foodIntakes} editable />
          </>
        ) : <p className="empty">{t.food.none}</p>}
      </section>
    </div>
  );
}
