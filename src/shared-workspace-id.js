const FOLDER_WORKSPACE_ID = /^(?:folder:)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

export function folderWorkspaceIdentity(id) {
  return typeof id === 'string' ? FOLDER_WORKSPACE_ID.exec(id.trim())?.[1].toLowerCase() || '' : ''
}

export function workspaceIdsMatch(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || !left.trim() || !right.trim()) return false
  if (left.trim() === right.trim()) return true
  const identity = folderWorkspaceIdentity(left)
  return Boolean(identity && identity === folderWorkspaceIdentity(right))
}
