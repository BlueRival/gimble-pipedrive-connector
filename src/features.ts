// The field capabilities the objects of this connector declare.

export const readWrite = { readable: true, writable: 'always', requiredOnCreate: false, clearable: true } as const;
export const readOnly = { readable: true, writable: 'never', requiredOnCreate: false, clearable: false } as const;
/** Given when the record is made, and never changed after. */
export const createOnly = { ...readOnly, writable: 'create_only' } as const;
export const unreadable = { ...readOnly, readable: false } as const;
