import { formatMeasure } from "@/format";
import type { Recipe } from "@/pipeline/schema";

const COLUMNS = ["Ingredient", "Amount", "Alternative", "From the recipe"];
const NOT_STATED = "Not stated";
const CELL_CLASS = "py-2.5 pr-4 align-top";

function formatServings(servings: Recipe["servings"]): string {
  if (!servings) return NOT_STATED;
  const { min, max } = servings;
  return min === max ? `${min}` : `${min}-${max}`;
}

export function RecipeTable({ recipe }: { recipe: Recipe }) {
  const { title, ingredients, servings, yield: recipeYield } = recipe;

  return (
    <>
      <p className="font-bold text-heading">{title}</p>
      <p className="text-muted">
        Servings: {formatServings(servings)}
        {recipeYield && `. Yield: ${recipeYield.text}`}
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-xl text-left text-sm">
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <th key={column} scope="col" className="pr-4 pb-2 text-heading">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ingredients.map(({ name, recommended, alternative, sourceText }, index) => (
              <tr key={index} className="border-t border-divider">
                <th scope="row" className={`${CELL_CLASS} text-heading`}>
                  {name}
                </th>
                <td className={CELL_CLASS}>{formatMeasure(recommended)}</td>
                <td className={CELL_CLASS}>{alternative && formatMeasure(alternative)}</td>
                <td className={`${CELL_CLASS} text-muted`}>“{sourceText}”</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
