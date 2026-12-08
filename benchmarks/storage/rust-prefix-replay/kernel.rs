// EXPERIMENT ONLY. Dependency-free numeric replay kernel for validated
// answer-only histories with the fixed empty base. JS owns collation,
// signature interning and final projection. This is not a storage engine.
const LIMIT: usize = 100_000;
const MAX_INPUT: usize = 4 + 5 * LIMIT;
const MAX_OUTPUT: usize = 4 + 2 * LIMIT;

// Packed u32 input:
// [nodeCount,rowCount,keyCount,questionCount,
//  parent[n],nodeKey[n],keyQuestion[k],rowBefore[r],rowKey[r]]
// Refs are 1-based, keys/questions are 0-based. Rows are in canonical
// clock/id order, already validated by the trusted JS reader.
// Output: [entryCount,attemptCount,firstVisits,coverageVisits,
//          key,count,...] in first canonical encounter order.
fn replay(input: &[u32], out: &mut [u32]) -> Result<(), u32> {
    if input.len() < 4 { return Err(1); }
    let n = input[0] as usize;
    let r = input[1] as usize;
    let k = input[2] as usize;
    let q = input[3] as usize;
    if n > LIMIT || r > LIMIT || k > n || q > k ||
        input.len() != 4 + 2*n + k + 2*r || out.len() != 4 + 2*k {
        return Err(1);
    }
    let parents = &input[4..4+n];
    let keys = &input[4+n..4+2*n];
    let key_questions = &input[4+2*n..4+2*n+k];
    let before = &input[4+2*n+k..4+2*n+k+r];
    let row_keys = &input[4+2*n+k+r..];
    if key_questions.iter().any(|&x| x as usize >= q) { return Err(1); }
    let mut offsets = vec![0usize; k+1];
    for i in 0..n {
        let parent = parents[i] as usize;
        let key = keys[i] as usize;
        if parent > i || key >= k ||
            (parent > 0 && key_questions[keys[parent-1] as usize] != key_questions[key]) {
            return Err(1);
        }
        offsets[key+1] += 1;
    }
    for j in 1..=k { offsets[j] += offsets[j-1]; }
    let mut weights = vec![0u32; n+1];
    let mut seen = vec![false; n+1];
    let mut encountered = vec![false; k];
    let mut order = Vec::<usize>::with_capacity(k);
    let mut additions = vec![0u32; k];
    let mut changes = vec![0u32; q];
    let mut path = Vec::<usize>::new();
    let mut first_visits = 0u32;
    let mut coverage_visits = 0u32;
    for i in 0..r {
        let key = row_keys[i] as usize;
        let mut rf = before[i] as usize;
        if key >= k || rf > n ||
            (rf > 0 && key_questions[keys[rf-1] as usize] != key_questions[key]) {
            return Err(1);
        }
        changes[key_questions[key] as usize] += 1;
        if rf > 0 { weights[rf] += 1; }
        path.clear();
        while rf > 0 && !seen[rf] {
            seen[rf] = true;
            path.push(rf);
            rf = parents[rf-1] as usize;
        }
        for &ref_id in path.iter().rev() {
            let key_id = keys[ref_id-1] as usize;
            if !encountered[key_id] {
                encountered[key_id] = true;
                order.push(key_id);
            }
            first_visits += 1;
        }
        if !encountered[key] {
            encountered[key] = true;
            order.push(key);
        }
        additions[key] += 1;
    }
    let mut first_child = vec![0usize; n+1];
    let mut next_sibling = vec![0usize; n+1];
    for rf in (1..=n).rev() {
        let parent = parents[rf-1] as usize;
        weights[parent] += weights[rf];
        next_sibling[rf] = first_child[parent];
        first_child[parent] = rf;
    }
    // The kth occurrence subtrees of a signature partition the observed
    // endpoints that contain at least k copies. Store ranks in a single
    // flat array of at most n counters, not per-history expanded lists.
    let mut coverage = vec![0u32; n];
    let mut active = vec![0usize; k];
    let mut stack = Vec::<i32>::new();
    if first_child[0] != 0 { stack.push(first_child[0] as i32); }
    while let Some(item) = stack.pop() {
        let rf = item.unsigned_abs() as usize;
        let key = keys[rf-1] as usize;
        if item < 0 {
            if active[key] == 0 { return Err(3); }
            active[key] -= 1;
            continue;
        }
        if next_sibling[rf] != 0 { stack.push(next_sibling[rf] as i32); }
        if weights[rf] == 0 { continue; }
        if !encountered[key] { return Err(3); }
        let index = offsets[key]+active[key];
        if index >= offsets[key+1] { return Err(3); }
        coverage[index] += weights[rf];
        if coverage[index] > changes[key_questions[key] as usize] { return Err(3); }
        active[key] += 1;
        coverage_visits += 1;
        stack.push(-(rf as i32));
        if first_child[rf] != 0 { stack.push(first_child[rf] as i32); }
    }
    let mut total = 0u32;
    for (i, &key) in order.iter().enumerate() {
        let required = changes[key_questions[key] as usize];
        if required == 0 { return Err(3); }
        let minimum = coverage[offsets[key]..offsets[key+1]].iter()
            .take_while(|&&v| v == required).count() as u32;
        let count = minimum + additions[key];
        total += count;
        if total as usize > LIMIT { return Err(2); }
        out[4+2*i] = key as u32;
        out[5+2*i] = count;
    }
    out[0] = order.len() as u32;
    out[1] = total;
    out[2] = first_visits;
    out[3] = coverage_visits;
    Ok(())
}

// Trusted in-process ABI: JS allocates both disjoint arrays through
// alloc_words and frees exactly the returned pointers and lengths.
// This is NOT a safe arbitrary pointer interface for untrusted callers.
#[no_mangle]
pub extern "C" fn alloc_words(len: u32) -> *mut u32 {
    if len == 0 || len as usize > MAX_INPUT.max(MAX_OUTPUT) {
        return std::ptr::null_mut();
    }
    Box::into_raw(vec![0u32; len as usize].into_boxed_slice()) as *mut u32
}

#[no_mangle]
pub unsafe extern "C" fn free_words(ptr: *mut u32, len: u32) {
    if !ptr.is_null() && len > 0 && len as usize <= MAX_INPUT.max(MAX_OUTPUT) {
        drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len as usize)));
    }
}

#[no_mangle]
pub unsafe extern "C" fn replay_words(input: *const u32, len: u32, output: *mut u32, out_len: u32) -> u32 {
    if input.is_null() || output.is_null() || len < 4 || out_len < 4 ||
        len as usize > MAX_INPUT || out_len as usize > MAX_OUTPUT {
        return 1;
    }
    let input = std::slice::from_raw_parts(input, len as usize);
    let output = std::slice::from_raw_parts_mut(output, out_len as usize);
    match replay(input, output) { Ok(()) => 0, Err(code) => code }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn repeated_signature_and_branching_before() {
        // q0: nodes a, a/b, a/b/a, b, b/a, b/a/a, branch additions.
        // Both histories contain a twice and b once; two c additions.
        let input = [8,2,3,1,
            0,1,2,0,4,5,3,6,
            0,1,0,1,0,0,2,2,
            0,0,0,
            3,6,
            2,2];
        let mut out = [0;10];
        assert_eq!(replay(&input,&mut out),Ok(()));
        assert_eq!(&out[..10], &[3,5,6,6,0,2,1,1,2,2]);
    }
    #[test]
    fn malformed_and_empty() {
        assert_eq!(replay(&[0,0,0,0],&mut [0;4]),Ok(()));
        assert_eq!(replay(&[1,1,1,1,1,0,0,0,0],&mut [0;6]),Err(1));
        assert_eq!(replay(&[1,1,1,1,0,0,1,0,0],&mut [0;6]),Err(1));
    }
}
