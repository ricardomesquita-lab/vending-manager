type Value = string | number | boolean | null | object;
type Condition = { column: string; operator: string; value: Value };
type Field = { column: string } | { relation: string; fields: Field[] };

const relations: Record<string, [string, string]> = {
  'products.product_categories': ['category_id', 'id'],
  'purchases.suppliers': ['supplier_id', 'id'],
  'expenses.suppliers': ['supplier_id', 'id'],
  'inventory_counts.profiles': ['created_by', 'id'],
  'replenishments.profiles': ['created_by', 'id'],
  'inventory_counts.inventory_count_lines': ['id', 'inventory_count_id'],
  'replenishments.replenishment_lines': ['id', 'replenishment_id'],
  'sales.sale_lines': ['id', 'sale_id'],
  'sale_lines.sales': ['sale_id', 'id'],
  'sale_lines.machine_slots': ['machine_slot_id', 'id'],
  'replenishment_lines.machine_slots': ['machine_slot_id', 'id'],
};

export function identifier(name: string) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('Identificador SQL inválido.');
  return `"${name}"`;
}

function projection(source: string): Field[] {
  const tokens = source.match(/[a-z_][a-z0-9_]*|[(),*]/g) ?? [];
  let cursor = 0;
  function read(): Field[] {
    const fields: Field[] = [];
    while (cursor < tokens.length && tokens[cursor] !== ')') {
      const name = tokens[cursor++];
      if (name === ',') continue;
      if (tokens[cursor] === 'inner') cursor++;
      if (tokens[cursor] === '(') {
        cursor++;
        const fieldsForRelation = read();
        if (tokens[cursor++] !== ')') throw new Error('Seleção SQL incompleta.');
        fields.push({ relation: name, fields: fieldsForRelation });
      } else {
        fields.push({ column: name });
      }
    }
    return fields;
  }
  return read();
}

function relationship(table: string, relation: string): [string, string] {
  const defined = relations[`${table}.${relation}`];
  if (defined) return defined;
  if (relation === 'machines') return ['machine_id', 'id'];
  if (relation === 'products') return ['product_id', 'id'];
  throw new Error(`Relação SQL desconhecida: ${table}.${relation}.`);
}

export class SqlQuery {
  private fields = '*';
  private conditions: Condition[] = [];
  private ordering: string[] = [];
  private rowLimit?: number;
  private mutation?: { values: Record<string, Value>; conflict?: string; update?: boolean };

  constructor(private table: string) {}

  select(fields: string) { this.fields = fields; return this; }
  eq(column: string, value: Value) { return this.filter(column, '=', value); }
  isNull(column: string) { return this.filter(column, 'is null', null); }
  gt(column: string, value: Value) { return this.filter(column, '>', value); }
  gte(column: string, value: Value) { return this.filter(column, '>=', value); }
  lte(column: string, value: Value) { return this.filter(column, '<=', value); }
  order(column: string, { ascending = true } = {}) {
    this.ordering.push(`${identifier(column)} ${ascending ? 'asc' : 'desc'}`);
    return this;
  }
  limit(count: number) { this.rowLimit = count; return this; }
  insert(values: Record<string, Value>) { this.mutation = { values }; return this; }
  update(values: Record<string, Value>) { this.mutation = { values, update: true }; return this; }
  upsert(values: Record<string, Value>, { onConflict }: { onConflict: string }) {
    this.mutation = { values, conflict: onConflict };
    return this;
  }

  private filter(column: string, operator: string, value: Value) {
    this.conditions.push({ column, operator, value });
    return this;
  }

  build() {
    const parameters: Value[] = [];
    const bind = (value: Value) => `$${parameters.push(value)}`;
    const table = `public.${identifier(this.table)}`;
    const apply = (alias: string, column: string, condition: Condition) =>
      `${alias}.${identifier(column)} ${condition.operator}${condition.operator === 'is null' ? '' : ' ' + bind(condition.value)}`;
    const conditions = this.conditions.map((condition) => {
      const [relation, column] = condition.column.split('.');
      if (!column) return apply('source', relation, condition);
      const [local, remote] = relationship(this.table, relation);
      return `exists (select 1 from public.${identifier(relation)} related where related.${identifier(remote)} = source.${identifier(local)} and ${apply('related', column, condition)})`;
    });
    const where = conditions.length ? ` where ${conditions.join(' and ')}` : '';

    if (this.mutation) {
      const { values, conflict, update } = this.mutation;
      const entries = Object.entries(values);
      const columns = entries.map(([column]) => identifier(column));
      if (update) {
        if (!where) throw new Error('A atualização necessita de um filtro.');
        const assignments = entries.map(([column, value]) => `${identifier(column)} = ${bind(value)}`);
        return { text: `update ${table} source set ${assignments.join(', ')}${where}`, parameters };
      }
      const placeholders = entries.map(([, value]) => bind(value));
      const conflictColumns = conflict?.split(',').map(identifier);
      const assignments = columns.filter((column) => !conflictColumns?.includes(column)).map((column) => `${column} = excluded.${column}`);
      const onConflict = conflictColumns ? ` on conflict (${conflictColumns.join(', ')}) ${assignments.length ? `do update set ${assignments.join(', ')}` : 'do nothing'}` : '';
      return { text: `insert into ${table} (${columns.join(', ')}) values (${placeholders.join(', ')})${onConflict}`, parameters };
    }

    let aliases = 0;
    function select(fields: Field[], tableName: string, alias: string): string {
      return fields.map((field) => {
        if ('column' in field) return `${alias}.${field.column === '*' ? '*' : identifier(field.column)}`;
        const { relation } = field;
        const [local, remote] = relationship(tableName, relation);
        const target = `r${++aliases}`;
        const related = `select ${select(field.fields, relation, target)} from public.${identifier(relation)} ${target} where ${target}.${identifier(remote)} = ${alias}.${identifier(local)}`;
        return `(select coalesce(json_agg(row_data), '[]'::json) from (${related}) row_data) as ${identifier(relation)}`;
      }).join(', ');
    }

    const order = this.ordering.length ? ` order by ${this.ordering.join(', ')}` : '';
    const limit = this.rowLimit === undefined ? '' : ` limit ${bind(this.rowLimit)}`;
    return { text: `select ${select(projection(this.fields), this.table, 'source')} from ${table} source${where}${order}${limit}`, parameters };
  }
}
