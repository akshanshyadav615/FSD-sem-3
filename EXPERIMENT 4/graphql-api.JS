import express from "express";
import { buildSchema } from "graphql";
import { createHandler } from "graphql-http/lib/use/express";

// 1. Schema: what clients can ask for
const schema = buildSchema(`
  type Book {
    id: ID!
    title: String!
    author: String!
  }

  type Query {
    books: [Book!]!
    book(id: ID!): Book
  }

  type Mutation {
    addBook(title: String!, author: String!): Book!
    deleteBook(id: ID!): Boolean!
  }
`);

// In-memory data (resets on restart)
let books = [{ id: "1", title: "Clean Code", author: "Robert C. Martin" }];
let nextId = 2;

// 2. Resolvers: how each field is fulfilled
const rootValue = {
  books: () => books,
  book: ({ id }) => books.find((b) => b.id === id),
  addBook: ({ title, author }) => {
    const book = { id: String(nextId++), title, author };
    books.push(book);
    return book;
  },
  deleteBook: ({ id }) => {
    const before = books.length;
    books = books.filter((b) => b.id !== id);
    return books.length < before;
  },
};

// 3. Server
const app = express();
app.all("/graphql", createHandler({ schema, rootValue }));
app.listen(4000, () => console.log("GraphQL API at http://localhost:4000/graphql"));