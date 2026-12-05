export const tr = (translate, ...parameters) => parameters.length ? { translate, with: parameters } : { translate };
export const ui = (id, ...parameters) => tr("tzgq.ui." + id, ...parameters);
