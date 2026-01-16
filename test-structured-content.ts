/**
 * Test script to verify structured_content extraction
 */

const ENDPOINT = 'http://localhost:8080';

async function testStructuredContent() {
  console.log('========================================');
  console.log('Testing Structured Content Extraction');
  console.log('========================================\n');

  const requestPayload = {
    collection: 'booking_mcp__get_adoptions',
    query: {
      fields: {
        content: {
          type: 'column',
          column: 'content',
        },
        structured_content: {
          type: 'column',
          column: 'structured_content',
        },
      },
    },
    arguments: {
      customer_name: {
        type: 'literal',
        value: 'Panera',
      },
    },
    collection_relationships: {},
  };

  console.log('Request payload:');
  console.log(JSON.stringify(requestPayload, null, 2));
  console.log('\nSending request...\n');

  try {
    const response = await fetch(`${ENDPOINT}/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestPayload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Request failed with status ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    
    console.log('✓ Request completed\n');
    console.log('Full Response:');
    console.log(JSON.stringify(data, null, 2));
    
    // Check the structured_content field
    if (data && data.length > 0 && data[0].rows && data[0].rows.length > 0) {
      const row = data[0].rows[0].__value || data[0].rows[0];
      
      console.log('\n========================================');
      console.log('RESULT ANALYSIS');
      console.log('========================================');
      
      console.log('\n1. Content field:');
      console.log(JSON.stringify(row.content, null, 2));
      
      console.log('\n2. Structured Content field:');
      if (row.structured_content) {
        console.log('✓ structured_content is present!');
        console.log('Length:', row.structured_content.length, 'characters');
        console.log('Preview (first 500 chars):');
        console.log(row.structured_content.substring(0, 500));
      } else {
        console.log('✗ structured_content is NULL or missing');
      }
    }
  } catch (error) {
    console.error('✗ Request failed');
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }

  console.log('\n========================================');
  console.log('Test completed!');
  console.log('========================================');
}

testStructuredContent().catch((error) => {
  console.error('Unhandled error:', error);
  process.exit(1);
});

