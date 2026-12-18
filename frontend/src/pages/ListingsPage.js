import { useEffect, useRef, useState } from "react";
import { fetchProperties } from "../api/client";
import PropertyCard from "../components/PropertyCard";
import PropertyFilters from "../components/PropertyFilters";
import Pagination from "../components/Pagination";

export default function ListingsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({});
  const [sort, setSort] = useState({});
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(20);
  const activeRequest = useRef(null);
  // The UI starts at page 1; SQL offsets count rows skipped from zero.
  const offset = (currentPage - 1) * itemsPerPage;

  function handleSearch(params) {
    // Cancel immediately so an older response cannot update the next search.
    activeRequest.current?.abort();
    setLoading(true);
    setError("");
    setFilters({ ...params });
    setSort({});
    setCurrentPage(1);
  }

  function handleSortChange(event) {
    const [sortBy, sortOrder] = event.target.value.split(":");
    activeRequest.current?.abort();
    setLoading(true);
    setError("");
    setSort(sortBy ? { sortBy, sortOrder } : {});
    setCurrentPage(1);
  }

  function handlePageChange(page) {
    if (page === currentPage) return;
    activeRequest.current?.abort();
    setLoading(true);
    setError("");
    setCurrentPage(page);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError("");
    fetchProperties({ ...filters, ...sort, limit: itemsPerPage, offset }, { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(error => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, sort, itemsPerPage, offset]);

  return (
    <main id="main" className="listings-page">
      <PropertyFilters onSearch={handleSearch} />
      <label className="property-sorting">
        Sort by
        <select name="sort" value={sort.sortBy ? `${sort.sortBy}:${sort.sortOrder}` : ""} onChange={handleSortChange}>
          <option value="">Default order</option>
          <option value="L_SystemPrice:asc">Price: low to high</option>
          <option value="L_SystemPrice:desc">Price: high to low</option>
          <option value="ListingContractDate:desc">Date listed: newest first</option>
          <option value="ListingContractDate:asc">Date listed: oldest first</option>
          <option value="LM_Int2_3:desc">Square footage: largest first</option>
          <option value="LM_Int2_3:asc">Square footage: smallest first</option>
          <option value="L_Keyword2:desc">Beds: most first</option>
          <option value="L_Keyword2:asc">Beds: fewest first</option>
        </select>
      </label>
      <section aria-label="Property listings" aria-busy={loading}>
        {loading ? (
          <div className="status-panel" role="status"><span className="spinner" aria-hidden="true" />Loading properties…</div>
        ) : error ? (
          <div className="status-panel error-panel" role="alert">
            <h2>We couldn’t load the properties</h2>
            <p>{error}</p>
            <button onClick={() => setFilters({ ...filters })}>Try again</button>
          </div>
        ) : (
          <>
            <div className="results-heading">
              <h2>Explore properties</h2>
              <p role="status">
                Showing {data.results.length ? (offset + 1).toLocaleString("en-US") : 0}-{data.results.length ? (offset + data.results.length).toLocaleString("en-US") : 0} of {data.total.toLocaleString("en-US")} properties
              </p>
            </div>
            {data.results.length === 0 ? (
              <div className="status-panel"><h2>No properties found</h2><p>No properties match your search. Try changing or clearing the filters.</p></div>
            ) : (
              <div className="property-grid">
                {data.results.map(property => <PropertyCard key={property.L_ListingID} property={property} />)}
              </div>
            )}
            {/* Round up so a partially filled final page is still reachable. */}
            <Pagination currentPage={currentPage} totalPages={Math.ceil(data.total / itemsPerPage)} onPageChange={handlePageChange} />
          </>
        )}
      </section>
    </main>
  );
}
