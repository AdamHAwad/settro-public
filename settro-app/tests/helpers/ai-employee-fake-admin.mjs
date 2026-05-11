const DEFAULT_TABLES = {
  ai_employee_runs: [],
  ai_employee_recommendations: [],
  ai_employee_approval_requests: [],
  ai_employee_action_logs: [],
  ai_employee_knowledge_sources: [],
  ai_employee_memory_namespaces: [],
  ai_employee_memories: [],
  ai_employee_memory_consolidations: [],
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function compareValues(left, right) {
  if (left === right) return 0;
  if (left == null) return -1;
  if (right == null) return 1;
  if (left > right) return 1;
  if (left < right) return -1;
  return 0;
}

export function createAiEmployeeFakeAdmin(options = {}) {
  const nowBase = new Date("2026-03-25T12:00:00.000Z").getTime();
  const state = {
    tables: clone(DEFAULT_TABLES),
    failures: {
      memoryUpsertError: null,
      memoryNamespaceInsertError: null,
      memoryNamespaceSelectMissesRemaining: 0,
      approvalRequestUpdateError: null,
      ...clone(options.failures || {}),
    },
    counters: {
      id: 0,
      time: 0,
    },
  };

  function nextId(prefix) {
    state.counters.id += 1;
    return `${prefix}-${state.counters.id}`;
  }

  function nextTimestamp() {
    const value = new Date(nowBase + state.counters.time * 1000).toISOString();
    state.counters.time += 1;
    return value;
  }

  function withDefaults(table, row) {
    const copy = clone(row);
    copy.id ||= nextId(table);
    copy.created_at ||= nextTimestamp();

    if (table === "ai_employee_runs") {
      copy.status ||= "queued";
      copy.input_payload ||= {};
      copy.output_summary ||= {};
      copy.started_at ||= copy.created_at;
      copy.completed_at ||= null;
      copy.error_code ||= null;
      copy.error_message ||= null;
    }

    if (table === "ai_employee_recommendations") {
      copy.status ||= "active";
      copy.evidence ||= [];
      copy.proposed_actions ||= [];
      copy.acted_at ||= null;
    }

    if (table === "ai_employee_approval_requests") {
      copy.status ||= "pending";
      copy.payload ||= {};
      copy.requested_channels ||= [];
      copy.expires_at ||= null;
      copy.acted_at ||= null;
      copy.acted_by ||= null;
    }

    if (table === "ai_employee_action_logs") {
      copy.metadata ||= {};
      copy.run_id ||= null;
    }

    if (table === "ai_employee_knowledge_sources") {
      copy.metadata ||= {};
      copy.freshness_at ||= null;
      copy.status ||= "active";
      copy.scope ||= "restaurant";
    }

    if (table === "ai_employee_memory_namespaces") {
      copy.status ||= "active";
      copy.consolidation_config ||= {};
      copy.retention_policy ||= {};
      copy.last_ingested_at ||= null;
      copy.last_consolidated_at ||= null;
      copy.last_queried_at ||= null;
    }

    if (table === "ai_employee_memories") {
      copy.raw_payload ||= {};
      copy.importance ||= 50;
      copy.status ||= "active";
      copy.dedupe_key ||= null;
      copy.consolidated_at ||= null;
      copy.entities ||= null;
      copy.topics ||= null;
    }

    return copy;
  }

  class Query {
    constructor(table) {
      this.table = table;
      this.filters = [];
      this.orderBys = [];
      this.limitValue = null;
      this.mode = "select";
      this.payload = null;
      this.updatePayload = null;
      this.upsertOptions = {};
      this.selectColumns = null;
      this.resultKind = "many";
      this.resultPromise = null;
    }

    select(columns) {
      this.selectColumns = columns;
      return this;
    }

    insert(payload) {
      this.mode = "insert";
      this.payload = Array.isArray(payload) ? payload : [payload];
      return this;
    }

    update(values) {
      this.mode = "update";
      this.updatePayload = clone(values);
      return this;
    }

    async upsert(payload, options = {}) {
      const rows = Array.isArray(payload) ? payload : [payload];

      if (
        this.table === "ai_employee_memories" &&
        state.failures.memoryUpsertError
      ) {
        return {
          data: null,
          error: state.failures.memoryUpsertError,
        };
      }

      const conflictColumns = String(options.onConflict || "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      const tableRows = state.tables[this.table];
      const upserted = [];

      for (const rawRow of rows) {
        const nextRow = withDefaults(this.table, rawRow);
        let conflictIndex = -1;

        if (conflictColumns.length > 0) {
          const conflictValues = conflictColumns.map((column) => nextRow[column]);
          const canConflict = conflictValues.every(
            (value) => value !== null && value !== undefined
          );

          if (canConflict) {
            conflictIndex = tableRows.findIndex((existingRow) =>
              conflictColumns.every(
                (column) => existingRow[column] === nextRow[column]
              )
            );
          }
        }

        if (conflictIndex >= 0) {
          tableRows[conflictIndex] = {
            ...tableRows[conflictIndex],
            ...nextRow,
          };
          upserted.push(clone(tableRows[conflictIndex]));
        } else {
          tableRows.push(nextRow);
          upserted.push(clone(nextRow));
        }
      }

      return {
        data: upserted,
        error: null,
      };
    }

    eq(column, value) {
      this.filters.push((row) => row[column] === value);
      return this;
    }

    in(column, values) {
      this.filters.push((row) => values.includes(row[column]));
      return this;
    }

    order(column, options = {}) {
      this.orderBys.push({ column, ascending: options.ascending !== false });
      return this;
    }

    limit(value) {
      this.limitValue = value;
      return this;
    }

    maybeSingle() {
      this.resultKind = "maybeSingle";
      return this.execute();
    }

    single() {
      this.resultKind = "single";
      return this.execute();
    }

    then(resolve, reject) {
      return this.execute().then(resolve, reject);
    }

    execute() {
      if (!this.resultPromise) {
        this.resultPromise = Promise.resolve(this.run());
      }

      return this.resultPromise;
    }

    run() {
      if (this.mode === "insert") {
        if (
          this.table === "ai_employee_memories" &&
          state.failures.memoryUpsertError
        ) {
          return {
            data: null,
            error: state.failures.memoryUpsertError,
          };
        }

        if (
          this.table === "ai_employee_memory_namespaces" &&
          state.failures.memoryNamespaceInsertError
        ) {
          return {
            data: null,
            error: state.failures.memoryNamespaceInsertError,
          };
        }

        const insertedRows = this.payload.map((row) =>
          withDefaults(this.table, row)
        );
        state.tables[this.table].push(...insertedRows);
        return this.finalize(insertedRows);
      }

      if (this.mode === "update") {
        if (
          this.table === "ai_employee_approval_requests" &&
          state.failures.approvalRequestUpdateError
        ) {
          return {
            data: null,
            error: state.failures.approvalRequestUpdateError,
          };
        }

        if (
          this.table === "ai_employee_memories" &&
          state.failures.memoryUpsertError
        ) {
          return {
            data: null,
            error: state.failures.memoryUpsertError,
          };
        }

        const filteredRows = this.filteredRows();
        for (const row of filteredRows) {
          Object.assign(row, clone(this.updatePayload));
        }
        return this.finalize(filteredRows);
      }

      return this.finalize(this.filteredRows());
    }

    filteredRows() {
      let rows = state.tables[this.table].filter((row) =>
        this.filters.every((predicate) => predicate(row))
      );

      for (const sort of this.orderBys) {
        rows = [...rows].sort((left, right) => {
          const result = compareValues(left[sort.column], right[sort.column]);
          return sort.ascending ? result : result * -1;
        });
      }

      if (Number.isInteger(this.limitValue)) {
        rows = rows.slice(0, this.limitValue);
      }

      return rows;
    }

    finalize(rows) {
      const clonedRows = clone(rows);

      if (this.resultKind === "single") {
        if (clonedRows.length !== 1) {
          return {
            data: null,
            error: new Error(
              `Expected exactly one row for ${this.table}, received ${clonedRows.length}`
            ),
          };
        }

        return { data: clonedRows[0], error: null };
      }

      if (this.resultKind === "maybeSingle") {
        if (
          this.table === "ai_employee_memory_namespaces" &&
          state.failures.memoryNamespaceSelectMissesRemaining > 0
        ) {
          state.failures.memoryNamespaceSelectMissesRemaining -= 1;
          return { data: null, error: null };
        }

        return { data: clonedRows[0] || null, error: null };
      }

      return { data: clonedRows, error: null };
    }
  }

  return {
    state,
    client: {
      from(table) {
        if (!Object.hasOwn(state.tables, table)) {
          throw new Error(`Unknown fake table: ${table}`);
        }

        return new Query(table);
      },
    },
    seed(table, row) {
      const seeded = withDefaults(table, row);
      state.tables[table].push(seeded);
      return clone(seeded);
    },
  };
}
